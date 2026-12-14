import 'package:drift/drift.dart';

/// Minimal stub executor used when running the dev-only Chrome UI preview
/// (where [InMemoryPreviewOwnerDatabase] handles all queries in-memory).
class _NoopWebExecutor extends QueryExecutor {
  @override
  SqlDialect get dialect => SqlDialect.sqlite;

  @override
  Future<bool> ensureOpen(QueryExecutorUser user) async => true;

  @override
  Future<void> runBatched(BatchedStatements statements) async {}

  @override
  Future<void> runCustom(String statement, [List<Object?>? args]) async {}

  @override
  Future<int> runDelete(String statement, List<Object?> args) async => 0;

  @override
  Future<int> runInsert(String statement, List<Object?> args) async => 0;

  @override
  Future<List<Map<String, Object?>>> runSelect(
    String statement,
    List<Object?> args,
  ) async =>
      const [];

  @override
  Future<int> runUpdate(String statement, List<Object?> args) async => 0;

  @override
  QueryExecutor beginExclusive() => _NoopWebExecutor();

  @override
  TransactionExecutor beginTransaction() => _NoopTransactionExecutor();
}

class _NoopTransactionExecutor extends _NoopWebExecutor
    implements TransactionExecutor {
  @override
  bool get supportsNestedTransactions => false;

  @override
  Future<void> rollback() async {}

  @override
  Future<void> send() async {}
}

QueryExecutor openOwnerDatabaseConnection() => _NoopWebExecutor();

QueryExecutor openInMemoryDatabaseConnection() => _NoopWebExecutor();
