package Plugins::MaterialMod::Static;

#
# LMS-Material
#
# Static asset serving for /material/html/*.{js,css,json,svg}:
#  - gzip (precompressed sibling .gz or on-disk cache) when the client accepts it
#  - per-file revision tokens (content hash) for long-lived, immutable URLs
#  - a stable global revision for DEVELOPMENT builds (no change on restart)
#
# MIT license.
#

use strict;

use Digest::MD5;
use File::Basename qw(dirname);
use File::Find ();
use File::Path qw(make_path);
use HTTP::Date ();
use Time::HiRes ();
use HTTP::Status qw(RC_OK RC_NOT_MODIFIED RC_NOT_FOUND);
use URI::Escape ();

use Slim::Utils::Log;
use Slim::Utils::Prefs;
use Slim::Utils::Timers;

my $log = logger('plugin.material-skin');

my $BASE = dirname(__FILE__) . '/HTML/material';
my $IMMUTABLE_AGE = 60 * 60 * 24 * 365; # 1 year
my $LEGACY_AGE = 60 * 60 * 24 * 7;      # what LMS core sends for static files
my $MIN_GZIP_SIZE = 1024;
my $GLOBAL_REV_TTL = 10;                # seconds between re-stats of the whole tree

our $URL_RE = qr{^/material/html/([A-Za-z0-9_\-./]+\.(?:js|css|json|svg))$};

my %CONTENT_TYPES = (
    js   => 'application/x-javascript',
    css  => 'text/css',
    json => 'application/json',
    svg  => 'image/svg+xml',
);

my %tokens;       # rel => { key => "size-mtime-inode", token => "..." }
my %noGain;       # gz cache key => 1 when gzip does not help
my $gzDir;
my $gzOk;
my $globalRev;
my $globalAt = 0;
my @warmQueue;
my $skinName;

sub init {
    my ($class) = @_;
    # LMS ships an old IO::Compress::Gzip::Constants that shadows the core IO::Compress
    # modules, so use the XS Compress::Raw::Zlib directly (gzip wrapper via WANT_GZIP).
    $gzOk = eval { require Compress::Raw::Zlib; Compress::Raw::Zlib::WANT_GZIP(); 1 } ? 1 : 0;
    if (!$gzOk) {
        $log->warn("Compress::Raw::Zlib not available - static files will be served uncompressed");
    }
    my $cacheDir = preferences('server')->get('cachedir');
    $gzDir = $cacheDir ? "$cacheDir/MaterialMod-gz" : undef;
    Slim::Web::Pages->addRawFunction($URL_RE, \&handler);
    # Pre-compress in the background, one file per tick, once start-up has settled.
    if ($gzOk && $gzDir) {
        Slim::Utils::Timers::setTimer(undef, Time::HiRes::time() + 30, \&_startWarm);
    }
}

sub _isAsset {
    my ($name) = @_;
    return $name =~ /\.(?:js|css|json|svg)$/i;
}

sub _skip {
    my ($name) = @_;
    return $name =~ /\.(?:gz|bak|orig|tmp)$/i || $name =~ /\.bak[-.]/i || $name =~ /~$/ || $name =~ /^\./;
}

# Resolve a skin-relative path (e.g. "html/js/main.js") to a file on disk.
sub _resolve {
    my ($rel) = @_;
    return undef if !defined $rel || $rel =~ m{(?:^|/)\.\.(?:/|$)} || $rel =~ m{^/};
    my $file = eval {
        $skinName ||= Slim::Web::HTTP::getSkinManager()->isaSkin('material') || 'material';
        Slim::Web::HTTP::fixHttpPath($skinName, $rel);
    };
    return $file if $file && -f $file;
    $file = "$BASE/$rel";
    return -f $file ? $file : undef;
}

sub _tokenForFile {
    my ($rel, $file) = @_;
    my @st = stat($file);
    return undef unless @st;
    my $key = join('-', $st[7], $st[9], $st[1]);
    my $entry = $tokens{$rel};
    return $entry->{token} if $entry && $entry->{key} eq $key;
    my $token;
    if (open(my $fh, '<', $file)) {
        binmode($fh);
        $token = substr(Digest::MD5->new->addfile($fh)->hexdigest, 0, 12);
        close($fh);
    }
    return undef unless $token;
    $tokens{$rel} = { key => $key, token => $token };
    return $token;
}

# Per-file revision token, falls back to the global revision.
sub rev {
    my ($rel) = @_;
    my $file = _resolve($rel);
    my $token = $file ? _tokenForFile($rel, $file) : undef;
    return $token || globalRev();
}

# "html/js/main.js?r=<token>"
sub url {
    my ($rel) = @_;
    return $rel . '?r=' . rev($rel);
}

# Hash of every file's path, size and mtime under HTML/material.
# Stable across restarts, changes as soon as any file is deployed.
sub globalRev {
    my $now = time();
    return $globalRev if $globalRev && ($now - $globalAt) < $GLOBAL_REV_TTL;
    my @entries;
    eval {
        File::Find::find({ no_chdir => 1, wanted => sub {
            my $name = $_;
            my $base = (split m{/}, $name)[-1];
            if (-d $name) {
                $File::Find::prune = 1 if $base =~ /^\./ && $name ne $BASE;
                return;
            }
            return if _skip($base);
            my @st = stat($name);
            return unless @st;
            push @entries, substr($name, length($BASE)) . ':' . $st[7] . ':' . $st[9];
        } }, $BASE);
    };
    if (@entries) {
        $globalRev = 'DEV-' . substr(Digest::MD5::md5_hex(join("\n", sort @entries)), 0, 10);
    } else {
        $globalRev ||= 'DEV-' . $now;
    }
    $globalAt = $now;
    return $globalRev;
}

sub _gzCachePath {
    my ($rel, $st) = @_;
    return undef unless $gzDir;
    my $safe = $rel;
    $safe =~ s{[^A-Za-z0-9_.\-/]}{_}g;
    return "$gzDir/$safe.$st->[7]-$st->[9].gz";
}

# Returns the path of an up-to-date gzip file for $file, or undef.
sub _gzipFor {
    my ($rel, $file, $st) = @_;

    # 1. Precompressed sibling shipped with the skin, used only when not older than the original.
    my $sib = "$file.gz";
    my @gst = stat($sib);
    if (@gst && $gst[9] >= $st->[9] && $gst[7] > 0) {
        return $sib;
    }

    return undef unless $gzOk;

    # 2. On-disk cache, keyed by size + mtime of the original.
    my $cache = _gzCachePath($rel, $st) || return undef;
    return undef if $noGain{$cache};
    return $cache if -s $cache;

    my $raw;
    if (open(my $fh, '<', $file)) {
        binmode($fh);
        local $/;
        $raw = <$fh>;
        close($fh);
    }
    return undef unless defined $raw && length($raw) >= $MIN_GZIP_SIZE;

    my $gz = _gzip(\$raw);
    if (!defined $gz) {
        $log->warn("gzip failed for $rel");
        $noGain{$cache} = 1;
        return undef;
    }
    if (length($gz) > length($raw) * 0.9) {
        $noGain{$cache} = 1;
        return undef;
    }

    my $dir = dirname($cache);
    eval { make_path($dir) unless -d $dir; };
    my $tmp = "$cache.$$.tmp";
    if (open(my $out, '>', $tmp)) {
        binmode($out);
        print $out $gz;
        if (close($out) && rename($tmp, $cache)) {
            # Drop older variants of the same file.
            my $prefix = substr($cache, 0, length($cache) - length(".$st->[7]-$st->[9].gz"));
            foreach my $old (glob(quotemeta($prefix) . '.*.gz')) {
                next if $old eq $cache;
                next unless $old =~ /\.\d+-\d+\.gz$/;
                unlink($old);
            }
            return $cache;
        }
        unlink($tmp);
    }
    $log->warn("could not write gzip cache for $rel");
    return undef;
}

sub _gzip {
    my ($rawRef) = @_;
    my $gz;
    eval {
        my ($d, $status) = Compress::Raw::Zlib::Deflate->new(
            -Level        => 9,
            -WindowBits   => Compress::Raw::Zlib::WANT_GZIP(),
            -AppendOutput => 1,
        );
        die "deflate init $status" unless $d && $status == Compress::Raw::Zlib::Z_OK();
        my $out = '';
        my $input = $$rawRef;
        $status = $d->deflate($input, $out);
        die "deflate $status" unless $status == Compress::Raw::Zlib::Z_OK();
        $status = $d->flush($out);
        die "flush $status" unless $status == Compress::Raw::Zlib::Z_OK();
        $gz = $out;
    };
    return $@ ? undef : $gz;
}

sub _acceptsGzip {
    my ($request) = @_;
    my $ae = $request->header('Accept-Encoding') || '';
    return 0 unless $ae =~ /\bgzip\b/i;
    return 0 if $ae =~ /\bgzip\s*;\s*q\s*=\s*0(?:\.0*)?\s*(?:,|$)/i;
    return 1;
}

sub _readFile {
    my ($path) = @_;
    my $body = '';
    if (open(my $fh, '<', $path)) {
        binmode($fh);
        local $/;
        $body = <$fh>;
        close($fh);
        return \$body;
    }
    return undef;
}

sub _send {
    my ($httpClient, $response, $bodyRef) = @_;
    use bytes;
    my $body = $bodyRef || \'';
    if ($response->code() == RC_NOT_MODIFIED) {
        $response->remove_header('Content-Length', 'Content-Type');
    } else {
        $response->content_length(length($$body));
    }
    $response->header('Date' => HTTP::Date::time2str(time()));
    Slim::Web::HTTP::addHTTPResponse($httpClient, $response, $body, 1, 0);
}

sub _notFound {
    my ($httpClient, $response) = @_;
    my $body = 'Not found';
    $response->code(RC_NOT_FOUND);
    $response->content_type('text/plain');
    $response->header('Cache-Control' => 'no-cache');
    _send($httpClient, $response, \$body);
}

sub handler {
    my ($httpClient, $response) = @_;
    return unless $httpClient->connected;

    my $request = $response->request;
    my $uri = $request->uri;
    my ($rel) = $uri->path =~ $URL_RE;
    $rel = 'html/' . URI::Escape::uri_unescape($rel) if defined $rel;

    my $file = _resolve($rel);
    if (!$file) {
        return _notFound($httpClient, $response);
    }
    my @st = stat($file);
    my ($ext) = $file =~ /\.([A-Za-z0-9]+)$/;
    $ext = lc($ext || '');

    my $token = _tokenForFile($rel, $file) || '';
    my %query = $uri->query_form;
    my $r = $query{r};
    my $versioned = defined $r && length($r) && ($r eq $token || $r eq globalRev());

    my $gz = (_acceptsGzip($request) && $st[7] >= $MIN_GZIP_SIZE) ? _gzipFor($rel, $file, \@st) : undef;

    $response->code(RC_OK);
    $response->content_type($CONTENT_TYPES{$ext} || 'application/octet-stream');
    $response->header('Vary' => 'Accept-Encoding');
    $response->header('Last-Modified' => HTTP::Date::time2str($st[9]));
    $response->header('ETag' => '"' . $token . ($gz ? '-gz' : '') . '"');
    if ($versioned) {
        $response->header('Cache-Control' => "public, max-age=$IMMUTABLE_AGE, immutable");
        $response->expires(time() + $IMMUTABLE_AGE);
    } else {
        $response->header('Cache-Control' => "max-age=$LEGACY_AGE");
        $response->expires(time() + $LEGACY_AGE);
    }

    my $inm = $request->header('If-None-Match');
    if ($inm && $token) {
        my $etag = $response->header('ETag');
        foreach my $tag (split /\s*,\s*/, $inm) {
            $tag =~ s/^W\///;
            if ($tag eq $etag || $tag eq '*') {
                $response->code(RC_NOT_MODIFIED);
                return _send($httpClient, $response, \'');
            }
        }
    }

    my $body;
    if ($gz) {
        $body = _readFile($gz);
        if ($body) {
            $response->header('Content-Encoding' => 'gzip');
        } else {
            $response->header('ETag' => '"' . $token . '"');
        }
    }
    $body ||= _readFile($file);
    if (!$body) {
        return _notFound($httpClient, $response);
    }
    _send($httpClient, $response, $body);
}

# Background pre-compression so first requests do not pay the gzip cost.
sub _startWarm {
    @warmQueue = ();
    eval {
        File::Find::find({ no_chdir => 1, wanted => sub {
            my $name = $_;
            return if -d $name;
            my $base = (split m{/}, $name)[-1];
            return if _skip($base) || !_isAsset($base);
            return unless (-s $name || 0) >= $MIN_GZIP_SIZE;
            push @warmQueue, substr($name, length($BASE) + 1);
        } }, "$BASE/html");
    };
    main::INFOLOG && $log->is_info && $log->info("Pre-compressing " . scalar(@warmQueue) . " static files");
    Slim::Utils::Timers::setTimer(undef, Time::HiRes::time() + 0.2, \&_warmNext) if @warmQueue;
}

sub _warmNext {
    my $rel = shift @warmQueue;
    if ($rel) {
        eval {
            my $file = _resolve($rel);
            my @st = $file ? stat($file) : ();
            if (@st) {
                _gzipFor($rel, $file, \@st);
                _tokenForFile($rel, $file);
            }
        };
    }
    Slim::Utils::Timers::setTimer(undef, Time::HiRes::time() + 0.1, \&_warmNext) if @warmQueue;
}

1;
