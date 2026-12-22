package Plugins::MaterialMod::Albums1001;

#
# LMS-Material — 1001 Albums magazine helper
#
# Reads the public 1001albumsgenerator.com API and a Wikipedia REST
# summary. Does not modify the third-party 1001Albums plugin.
#

use strict;

use JSON::XS qw(decode_json encode_json);
use URI::Escape qw(uri_escape_utf8 uri_unescape);

use Slim::Networking::SimpleAsyncHTTP;
use Slim::Utils::Log;
use Slim::Utils::Prefs;

use constant PROJECT_API   => 'https://1001albumsgenerator.com/api/v1/projects/';
use constant PROJECT_SITE  => 'https://1001albumsgenerator.com/';
use constant CACHE_TTL     => 15 * 60;
use constant HTTP_TIMEOUT  => 15;

my $log = logger('plugin.material-skin');

# In-memory cache: { ts =>, payload => } keyed by username
my %CACHE;

sub handleToday {
    my ($request) = @_;

    my $username = '';
    eval {
        $username = preferences('plugin.1001albums')->get('username') || '';
    };

    if (!$username) {
        $request->addResult('configured', 0);
        $request->addResult('error', 'missing_username');
        $request->setStatusDone();
        return;
    }

    if (my $cached = _cacheGet($username)) {
        _addResults($request, $cached);
        $request->setStatusDone();
        return;
    }

    $request->setStatusProcessing();

    my $url = PROJECT_API . uri_escape_utf8($username);
    my $ua  = Slim::Utils::Misc::userAgentString();
    $ua =~ s{iTunes/4.7.1}{Mozilla/5.0};
    $ua .= ' LyrionMaterialMod/1001-today';

    Slim::Networking::SimpleAsyncHTTP->new(
        sub {
            my $response = shift;
            my $content  = $response->can('decoded_content') ? $response->decoded_content : $response->content;
            my $albumData = eval { decode_json($content) };
            if ($@ || !$albumData || ref($albumData) ne 'HASH') {
                $log->warn("1001-today: failed to parse project JSON: $@");
                $request->addResult('configured', 1);
                $request->addResult('username', $username);
                $request->addResult('error', 'bad_response');
                $request->setStatusDone();
                return;
            }

            my $payload = _buildPayload($request, $username, $albumData);
            my $wikiUrl = $payload->{wikipediaUrl} || '';
            if ($wikiUrl) {
                _fetchWikipedia($request, $username, $payload, $wikiUrl);
                return;
            }

            _cacheSet($username, $payload);
            _addResults($request, $payload);
            $request->setStatusDone();
        },
        sub {
            my $response = shift;
            my $error = (ref($response) && $response->can('error')) ? ($response->error || '') : ($response || '');
            $log->warn("1001-today: project API error: $error");
            $request->addResult('configured', 1);
            $request->addResult('username', $username);
            $request->addResult('projectUrl', PROJECT_SITE . $username);
            $request->addResult('error', ($error =~ /429/) ? 'rate_limited' : 'fetch_failed');
            $request->setStatusDone();
        },
        {
            cache   => 1,
            expires => CACHE_TTL,
            timeout => HTTP_TIMEOUT,
        }
    )->get($url, 'User-Agent' => $ua);

    return;
}

sub _buildPayload {
    my ($request, $username, $albumData) = @_;

    my $current = $albumData->{currentAlbum} || {};
    my $notes   = $albumData->{currentAlbumNotes} || '';
    my $history = ref($albumData->{history}) eq 'ARRAY' ? $albumData->{history} : [];

    my $payload = {
        configured      => 1,
        username        => $username,
        projectName     => $albumData->{name} || $username,
        projectUrl      => PROJECT_SITE . $username,
        shareableUrl    => $albumData->{shareableUrl} || '',
        paused          => $albumData->{paused} ? 1 : 0,
        updateFrequency => $albumData->{updateFrequency} || '',
        notes           => $notes,
    };

    if ($current && ($current->{name} || $current->{artist})) {
        $payload = { %$payload, %{ _albumFields($current) } };
        $payload->{play} = _resolvePlay($request, $current);
    }

    # If the current album was already rated, lift that rating up.
    if (my $uuid = $current->{uuid}) {
        for my $entry (@$history) {
            next unless ref($entry) eq 'HASH' && $entry->{album} && $entry->{album}->{uuid} && $entry->{album}->{uuid} eq $uuid;
            $payload->{personalRating} = defined $entry->{rating} ? $entry->{rating} : undef;
            $payload->{review}         = $entry->{review} || '';
            $payload->{globalRating}   = defined $entry->{globalRating} ? $entry->{globalRating} : undef;
            last;
        }
    }

    my @hist;
    for my $entry (@$history) {
        next unless ref($entry) eq 'HASH' && $entry->{album};
        my $row = _albumFields($entry->{album});
        $row->{personalRating} = defined $entry->{rating} ? $entry->{rating} : undef;
        $row->{review}         = $entry->{review} || '';
        $row->{reviewIsPrivate}= $entry->{reviewIsPrivate} ? 1 : 0;
        $row->{globalRating}   = defined $entry->{globalRating} ? $entry->{globalRating} : undef;
        $row->{generatedAt}    = $entry->{generatedAt} || '';
        $row->{play}           = _resolvePlay($request, $entry->{album});
        push @hist, $row;
    }
    # API history is oldest-first; show newest first.
    @hist = reverse @hist;
    $payload->{history} = \@hist;
    $payload->{historyCount} = scalar @hist;

    return $payload;
}

sub _albumFields {
    my ($album) = @_;
    $album ||= {};

    my $image = '';
    if (ref($album->{images}) eq 'ARRAY' && @{$album->{images}}) {
        # Prefer the largest listed cover.
        my @imgs = sort { ($b->{width} || 0) <=> ($a->{width} || 0) } @{$album->{images}};
        $image = $imgs[0]->{url} || '';
    }

    my @genres = ();
    for my $key (qw(genres styles subGenres)) {
        if (ref($album->{$key}) eq 'ARRAY') {
            for my $g (@{ $album->{$key} }) {
                next unless defined $g && $g ne '';
                $g =~ s/[-_]/ /g;
                push @genres, $g unless grep { lc($_) eq lc($g) } @genres;
            }
        }
    }

    return {
        uuid            => $album->{uuid} || '',
        title           => $album->{name} || '',
        artist          => $album->{artist} || '',
        year            => $album->{releaseDate} || '',
        genres          => \@genres,
        image           => $image,
        wikipediaUrl    => $album->{wikipediaUrl} || '',
        albumUrl        => $album->{globalReviewsUrl} || '',
        spotifyId       => $album->{spotifyId} || '',
        qobuzId         => $album->{qobuzId} || '',
        deezerId        => $album->{deezerId} || '',
        tidalId         => $album->{tidalId} || '',
        youtubeMusicId  => $album->{youtubeMusicId} || '',
        appleMusicId    => $album->{appleMusicId} || '',
        slug            => $album->{slug} || '',
    };
}

# Reuse the official plugin's play-path resolution (local library first,
# then Qobuz / TIDAL / Deezer / Spotty / …) without modifying that plugin.
sub _resolvePlay {
    my ($request, $album) = @_;
    return {} unless $album;

    my $play = {};
    eval {
        require Plugins::1001Albums::Plugin;
        my $client = $request->client();
        if (!$client) {
            eval { $client = Slim::Player::Client::clientRandom(); };
        }
        my $item = Plugins::1001Albums::Plugin::getAlbumItem($client, $album);
        return unless $item && ref($item) eq 'HASH';

        if (my $pt = $item->{passthrough}) {
            if (ref($pt) eq 'ARRAY' && $pt->[0] && ref($pt->[0]) eq 'HASH') {
                my $tags = $pt->[0]->{searchTags} || [];
                $tags = [$tags] unless ref($tags) eq 'ARRAY';
                for my $t (@$tags) {
                    if ($t && $t =~ /^album_id:(\d+)/) {
                        $play->{albumId} = $1;
                        $play->{source}  = 'library';
                    }
                }
            }
        }

        if (!$play->{albumId} && $item->{url} && !ref($item->{url})) {
            $play->{url}    = $item->{url};
            $play->{source} = _sourceFromUrl($item->{url});
        }
        if ($item->{favorites_url} && !ref($item->{favorites_url})) {
            $play->{favoritesUrl} = $item->{favorites_url};
        }
        1;
    };
    if ($@) {
        main::DEBUGLOG && $log->debug("1001-today: getAlbumItem failed: $@");
    }

    # Fallbacks if the official plugin is missing or returned nothing.
    if (!$play->{url} && !$play->{albumId}) {
        if ($album->{spotifyId}) {
            $play->{url}    = 'spotify:album:' . $album->{spotifyId};
            $play->{source} = 'spotify';
        } elsif ($album->{qobuzId} && $album->{qobuzId} ne '-1') {
            $play->{url}    = 'qobuz:album:' . $album->{qobuzId};
            $play->{source} = 'qobuz';
        } elsif ($album->{deezerId} && $album->{deezerId} ne '-1') {
            $play->{url}    = 'deezer://album:' . $album->{deezerId};
            $play->{source} = 'deezer';
        }
    }

    return $play;
}

sub _sourceFromUrl {
    my ($url) = @_;
    return 'spotify' if $url =~ /^spotify:/i;
    return 'qobuz'   if $url =~ /^qobuz:/i;
    return 'deezer'  if $url =~ /^deezer:/i;
    return 'tidal'   if $url =~ /tidal/i;
    return 'youtube' if $url =~ /youtube/i;
    return 'spoton'  if $url =~ /^spoton:/i;
    return 'remote';
}

sub _fetchWikipedia {
    my ($request, $username, $payload, $wikiUrl) = @_;

    my ($lang, $title) = _wikiTitleFromUrl($wikiUrl);
    if (!$title) {
        _cacheSet($username, $payload);
        _addResults($request, $payload);
        $request->setStatusDone();
        return;
    }

    my $api = sprintf('https://%s.wikipedia.org/api/rest_v1/page/summary/%s', $lang, uri_escape_utf8($title));
    my $ua  = 'LyrionMaterialMod/1001-today (https://lyrion.org; Wikipedia summary for album magazine view)';

    Slim::Networking::SimpleAsyncHTTP->new(
        sub {
            my $response = shift;
            my $content  = $response->can('decoded_content') ? $response->decoded_content : $response->content;
            my $json     = eval { decode_json($content) };
            if ($json && ref($json) eq 'HASH') {
                my $extract = $json->{extract} || '';
                $extract =~ s/\s+/ /g;
                $extract =~ s/^\s+|\s+$//g;
                $payload->{wikipediaExtract} = $extract;
                $payload->{wikipediaDescription} = $json->{description} || '';
            }
            _cacheSet($username, $payload);
            _addResults($request, $payload);
            $request->setStatusDone();
        },
        sub {
            # Wikipedia is optional; still return the album.
            main::DEBUGLOG && $log->debug("1001-today: Wikipedia summary failed");
            _cacheSet($username, $payload);
            _addResults($request, $payload);
            $request->setStatusDone();
        },
        {
            cache   => 1,
            expires => CACHE_TTL,
            timeout => HTTP_TIMEOUT,
        }
    )->get($api, 'User-Agent' => $ua, 'Accept' => 'application/json');
}

sub _wikiTitleFromUrl {
    my ($url) = @_;
    return unless $url && $url =~ m{https?://([a-zA-Z\-]+)\.wikipedia\.org/wiki/([^?#]+)};
    my ($lang, $title) = ($1, $2);
    $title = uri_unescape($title);
    $title =~ s/_/ /g;
    return ($lang, $title);
}

sub _addResults {
    my ($request, $payload) = @_;
    # Flatten top-level keys; encode lists as JSON strings for older CLI clients,
    # and also as native structures (LMS JSON/RPC keeps arrays).
    for my $key (sort keys %$payload) {
        my $val = $payload->{$key};
        if (ref($val) eq 'ARRAY' || ref($val) eq 'HASH') {
            $request->addResult($key, $val);
        } elsif (defined $val) {
            $request->addResult($key, $val);
        }
    }
}

sub _cacheGet {
    my ($username) = @_;
    my $hit = $CACHE{$username} || return;
    return unless $hit->{ts} && (time() - $hit->{ts}) < CACHE_TTL;
    return $hit->{payload};
}

sub _cacheSet {
    my ($username, $payload) = @_;
    $CACHE{$username} = { ts => time(), payload => $payload };
}

1;
