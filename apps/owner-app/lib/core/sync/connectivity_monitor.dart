import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';

/// Abstract connectivity interface so offline sync can be tested deterministically.
abstract class ConnectivityMonitor {
  Future<bool> isOnline();
  Stream<bool> get onOnlineChanged;
}

class ConnectivityPlusMonitor implements ConnectivityMonitor {
  ConnectivityPlusMonitor({Connectivity? connectivity})
      : _connectivity = connectivity ?? Connectivity();

  final Connectivity _connectivity;

  bool _hasConnection(List<ConnectivityResult> results) {
    return results.any((result) => result != ConnectivityResult.none);
  }

  @override
  Future<bool> isOnline() async {
    final results = await _connectivity.checkConnectivity();
    return _hasConnection(results);
  }

  @override
  Stream<bool> get onOnlineChanged {
    return _connectivity.onConnectivityChanged
        .map(_hasConnection)
        .distinct();
  }
}

class ManualConnectivityMonitor implements ConnectivityMonitor {
  ManualConnectivityMonitor({bool initialOnline = true})
      : _online = initialOnline;

  bool _online;
  final StreamController<bool> _controller = StreamController<bool>.broadcast();

  void setOnline(bool online) {
    if (_online == online) {
      return;
    }
    _online = online;
    _controller.add(online);
  }

  @override
  Future<bool> isOnline() async => _online;

  @override
  Stream<bool> get onOnlineChanged => _controller.stream;

  Future<void> dispose() => _controller.close();
}
