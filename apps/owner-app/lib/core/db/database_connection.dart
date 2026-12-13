import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// Opens the persistent Drift SQLite database on device.
QueryExecutor openOwnerDatabaseConnection() {
  return LazyDatabase(() async {
    final dir = await getApplicationDocumentsDirectory();
    final file = File(p.join(dir.path, 'paramkirana_owner.sqlite'));
    return NativeDatabase.createInBackground(file);
  });
}

/// Opens an in-memory SQLite database for unit and widget tests.
QueryExecutor openInMemoryDatabaseConnection() {
  return NativeDatabase.memory();
}
