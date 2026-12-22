package Plugins::MaterialMod::PcpExt;

# piCorePlayer extension switches.
# A switch is membership in onboot.lst on the persistent tce partition.
# Turning one on also loads the extension now. Turning one off does not
# unload it and does not reboot.

use strict;

my $DIR      = '/mnt/mmcblk0p2/tce';
my $ONBOOT   = $DIR . '/onboot.lst';
my $OPTIONAL = $DIR . '/optional';
my $LOAD     = '/usr/bin/tce-load';

sub _safe {
	my ($name) = @_;
	return unless defined $name;
	$name =~ s/^\s+|\s+$//g;
	return unless $name =~ /\A[A-Za-z0-9][A-Za-z0-9._+-]*\.tcz\z/;
	return if $name =~ /\.\./;
	return $name;
}

sub _locked {
	my ($name) = @_;
	return 1 if $name =~ /\A(?:pcp\.tcz|slimserver\.tcz)\z/;
	return 1 if $name =~ /\Apcp-[\d.]+-www\.tcz\z/;
	return 1 if $name =~ /KERNEL/;
	return 1 if $name =~ /\A(?:filesystems|ipv6-netfilter|media-rc)-/;
	return 0;
}

sub _base {
	my ($name) = @_;
	$name =~ s/\.tcz\z//;
	return $name;
}

sub _loaded {
	my ($name) = @_;
	return -d '/tmp/tcloop/' . _base($name) ? 1 : 0;
}

sub _read_boot {
	my @lines;
	open my $fh, '<', $ONBOOT or return ();
	while (my $line = <$fh>) {
		$line =~ s/\r?\n\z//;
		next if $line eq '' || $line =~ /\A#/;
		push @lines, $line;
	}
	close $fh;
	return @lines;
}

sub _write_boot {
	my (@lines) = @_;
	my $tmp = $ONBOOT . '.tmp';
	open my $fh, '>', $tmp or return 0;
	print {$fh} join("\n", @lines), "\n";
	close $fh or return 0;
	return rename $tmp, $ONBOOT;
}

sub _addr {
	my $addr = eval { Slim::Utils::Network::serverAddr() } || '';
	$addr =~ s/:\d+\z//;
	return $addr;
}

sub list {
	my ($request) = @_;
	$request->addResult('addr', _addr());
	unless (-f $ONBOOT && -d $OPTIONAL) {
		$request->addResult('ok', 0);
		$request->setStatusDone();
		return;
	}
	my %boot = map { $_ => 1 } _read_boot();
	opendir my $dh, $OPTIONAL or do {
		$request->addResult('ok', 0);
		$request->setStatusDone();
		return;
	};
	my @names = sort grep { /\.tcz\z/ && !/\.tcz\./ && -f "$OPTIONAL/$_" } readdir $dh;
	closedir $dh;
	@names = sort {
		($boot{$b} ? 1 : 0) <=> ($boot{$a} ? 1 : 0)
			|| $a cmp $b
	} @names;
	my $i = 0;
	foreach my $name (@names) {
		$request->addResultLoop('extensions_loop', $i, 'name', $name);
		$request->addResultLoop('extensions_loop', $i, 'onboot', $boot{$name} ? 1 : 0);
		$request->addResultLoop('extensions_loop', $i, 'loaded', _loaded($name));
		$request->addResultLoop('extensions_loop', $i, 'locked', _locked($name) ? 1 : 0);
		$i++;
	}
	$request->addResult('count', $i);
	$request->addResult('ok', 1);
	$request->setStatusDone();
}

sub set {
	my ($request) = @_;
	my $name = _safe($request->getParam('name'));
	my $on = $request->getParam('on');
	$on = (defined $on && $on =~ /\A(?:1|on|true)\z/i) ? 1 : 0;
	unless ($name && -f "$OPTIONAL/$name") {
		$request->addResult('ok', 0);
		$request->addResult('error', 'name');
		$request->setStatusDone();
		return;
	}
	if (!$on && _locked($name)) {
		$request->addResult('ok', 0);
		$request->addResult('error', 'locked');
		$request->setStatusDone();
		return;
	}
	my $seen = 0;
	my @keep;
	foreach my $line (_read_boot()) {
		if ($line eq $name) {
			$seen = 1;
			push @keep, $line if $on;
		} else {
			push @keep, $line;
		}
	}
	push @keep, $name if $on && !$seen;
	if (($on && !$seen) || (!$on && $seen)) {
		unless (_write_boot(@keep)) {
			$request->addResult('ok', 0);
			$request->addResult('error', 'write');
			$request->setStatusDone();
			return;
		}
	}
	if ($on && !_loaded($name) && -x $LOAD) {
		system("setsid $LOAD -i $name >>/tmp/pcp-tce-load.out 2>&1 &");
	}
	$request->addResult('ok', 1);
	$request->addResult('name', $name);
	$request->addResult('onboot', $on ? 1 : 0);
	$request->addResult('loaded', _loaded($name));
	$request->setStatusDone();
}

my $TAILSCALE = '/mnt/mmcblk0p2/tce/tailscale';
my $STATE     = '/usr/local/slimserver/prefs/plugin/state.prefs';

sub _ensure {
	my ($name) = @_;
	$name = _safe($name) or return 0;
	return 0 unless -f "$OPTIONAL/$name";
	my $seen = 0;
	my @keep;
	foreach my $line (_read_boot()) {
		if ($line eq $name) {
			$seen = 1;
			push @keep, $line;
		} else {
			push @keep, $line;
		}
	}
	unless ($seen) {
		push @keep, $name;
		_write_boot(@keep) or return 0;
	}
	if (!_loaded($name) && -x $LOAD) {
		system("setsid $LOAD -i $name >>/tmp/pcp-tce-load.out 2>&1 &");
	}
	return 1;
}

sub _drop {
	my ($name) = @_;
	$name = _safe($name) or return 0;
	return 0 if _locked($name);
	my $seen = 0;
	my @keep;
	foreach my $line (_read_boot()) {
		if ($line eq $name) {
			$seen = 1;
		} else {
			push @keep, $line;
		}
	}
	if ($seen) {
		_write_boot(@keep) or return 0;
	}
	return 1;
}

sub _plugin_on {
	my ($name) = @_;
	open my $fh, '<', $STATE or return 0;
	while (my $line = <$fh>) {
		return 1 if $line =~ /^\Q$name\E:\s*enabled\s*$/;
	}
	close $fh;
	return 0;
}

sub _plugin_set {
	my ($name, $on) = @_;
	my $verb = $on ? 'enablePlugin' : 'disablePlugin';
	my $ok = eval {
		Slim::Utils::PluginManager->$verb($name);
		1;
	};
	return 1 if $ok;
	return _plugin_on($name) ? 1 : 0 if $on && _plugin_on($name);
	return 0;
}

sub _running {
	my ($name) = @_;
	return 0 unless $name =~ /\A[A-Za-z0-9._-]+\z/;
	my $out = `pidof $name 2>/dev/null`;
	return ($out && $out =~ /\d/) ? 1 : 0;
}

sub _tailscale_bins {
	return ("$TAILSCALE/tailscale", "$TAILSCALE/tailscaled");
}

sub _tailscale_installed {
	my ($bin, $daemon) = _tailscale_bins();
	return (-x $bin && -x $daemon) ? 1 : 0;
}

sub _login_url {
	my $path = "$TAILSCALE/login.url";
	open my $fh, '<', $path or return '';
	my $url = <$fh> // '';
	close $fh;
	$url =~ s/\s+\z//;
	return $url;
}

sub _save_url {
	my ($url) = @_;
	open my $fh, '>', "$TAILSCALE/login.url" or return;
	print {$fh} $url, "\n";
	close $fh;
}

sub _sock { "$TAILSCALE/run/tailscaled.sock" }

sub start_tailscale {
	return 0 unless _tailscale_installed();
	return 1 if _running('tailscaled');
	system('mkdir -p ' . "$TAILSCALE/state $TAILSCALE/run");
	unlink _sock();
	system('sudo -n modprobe tun >/dev/null 2>&1');
	my ($bin, $daemon) = _tailscale_bins();
	my $sock = _sock();
	system(qq{setsid "$daemon" --state=$TAILSCALE/state/tailscaled.state --socket=$sock </dev/null >/tmp/tailscaled.log 2>&1 &});
	my $n = 0;
	while ($n < 20 && !_running('tailscaled')) {
		select(undef, undef, undef, 0.1);
		$n++;
	}
	return _running('tailscaled');
}

sub tailscale_login {
	start_tailscale() or return '';
	my ($bin) = _tailscale_bins();
	my $sock = _sock();
	my $out = `"$bin" --socket=$sock up --timeout=20s --accept-dns=false 2>&1`;
	my ($url) = $out =~ m{(https://login\.tailscale\.com/\S+)};
	_save_url($url) if $url;
	return $url || _login_url();
}

sub boot_components {
	return unless -f "$TAILSCALE/enabled";
	start_tailscale();
}

sub _bluetooth_on {
	return (_plugin_on('Bluetooth') && -f "$OPTIONAL/pcp-bt.tcz" && (grep { $_ eq 'pcp-bt.tcz' } _read_boot()) ? 1 : 0);
}

sub components {
	my ($request) = @_;
	$request->addResult('ok', 1);
	$request->addResult('addr', _addr());
	$request->addResultLoop('components_loop', 0, 'id', 'bluetooth');
	$request->addResultLoop('components_loop', 0, 'on', _bluetooth_on());
	$request->addResultLoop('components_loop', 0, 'title', 'Bluetooth');
	$request->addResultLoop('components_loop', 0, 'hint', 'Turns on the Bluetooth plugin and the piCorePlayer Bluetooth extension.');
	$request->addResultLoop('components_loop', 0, 'detail', '');
	my $url = _login_url();
	$request->addResultLoop('components_loop', 1, 'id', 'remote');
	$request->addResultLoop('components_loop', 1, 'on', (-f "$TAILSCALE/enabled" && _tailscale_installed()) ? 1 : 0);
	$request->addResultLoop('components_loop', 1, 'title', 'Remote access');
	$request->addResultLoop('components_loop', 1, 'hint', 'Installs Tailscale. The sign-in link opens in the browser.');
	$request->addResultLoop('components_loop', 1, 'detail', $url);
	$request->setStatusDone();
}

sub component_set {
	my ($request) = @_;
	my $id = $request->getParam('id') || '';
	my $on = $request->getParam('on');
	$on = (defined $on && $on =~ /\A(?:1|on|true)\z/i) ? 1 : 0;
	if ($id eq 'bluetooth') {
		if ($on) {
			_plugin_set('Bluetooth', 1);
			_ensure('pcp-bt.tcz');
		} else {
			_plugin_set('Bluetooth', 0);
			_drop('pcp-bt.tcz');
		}
		$request->addResult('ok', 1);
		$request->addResult('id', 'bluetooth');
		$request->addResult('on', _bluetooth_on());
		$request->addResult('detail', '');
		$request->setStatusDone();
		return;
	}
	if ($id eq 'remote') {
		if ($on) {
			unless (_tailscale_installed()) {
				$request->addResult('ok', 0);
				$request->addResult('error', 'missing');
				$request->setStatusDone();
				return;
			}
			open my $fh, '>', "$TAILSCALE/enabled" or do {
				$request->addResult('ok', 0);
				$request->addResult('error', 'write');
				$request->setStatusDone();
				return;
			};
			close $fh;
			my $url = tailscale_login();
			$request->addResult('ok', 1);
			$request->addResult('id', 'remote');
			$request->addResult('on', 1);
			$request->addResult('detail', $url);
			$request->setStatusDone();
			return;
		}
		unlink "$TAILSCALE/enabled";
		if (_running('tailscaled')) {
			my ($bin) = _tailscale_bins();
			my $sock = _sock();
			system(qq{"$bin" --socket=$sock down >/dev/null 2>&1});
			system('kill $(pidof tailscaled) >/dev/null 2>&1');
		}
		$request->addResult('ok', 1);
		$request->addResult('id', 'remote');
		$request->addResult('on', 0);
		$request->addResult('detail', '');
		$request->setStatusDone();
		return;
	}
	$request->addResult('ok', 0);
	$request->addResult('error', 'id');
	$request->setStatusDone();
}

1;
