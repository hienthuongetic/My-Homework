import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const blobKey = 'exams.sqlite';

export function blobSqlite(store, schema, migrations = []) {
  async function query(operation, writes = false) {
    for (let retry = 0; retry < 8; retry++) {
      const entry = await store.getWithMetadata(blobKey, { type: 'arrayBuffer', consistency: 'strong' });
      const directory = await mkdtemp(join(tmpdir(), 'homework-db-'));
      const filename = join(directory, blobKey);
      let connection;
      try {
        if (entry) await writeFile(filename, Buffer.from(entry.data));
        connection = new DatabaseSync(filename);
        connection.exec('PRAGMA journal_mode = DELETE');
        if (!entry) connection.exec(schema);
        if (migrations.length) {
          const { user_version: version } = connection.prepare('PRAGMA user_version').get();
          for (let index = version; index < migrations.length; index++) {
            connection.exec(migrations[index]);
            connection.exec('PRAGMA user_version = ' + (index + 1));
          }
        }
        const before = connection.prepare('SELECT total_changes() AS n').get().n;
        const result = operation(connection);
        const updated = writes && connection.prepare('SELECT total_changes() AS n').get().n !== before;
        connection.close();
        connection = undefined;
        if (!updated) return result;
        const modified = await store.set(blobKey, new Blob([await readFile(filename)]),
          entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
        if (modified.modified) return result;
      } finally {
        connection?.close();
        await rm(directory, { recursive: true, force: true });
      }
      await new Promise(resolve => setTimeout(resolve, 15 + Math.random() * (retry + 1) * 20));
    }
    throw new Error('Cơ sở dữ liệu đang bận. Vui lòng thử lại.');
  }

  function prepare(sql, params = []) {
    const write = connection => {
      const result = connection.prepare(sql).run(...params);
      return { success: true, meta: { changes: result.changes } };
    };
    return {
      bind: (...values) => prepare(sql, values),
      first: () => query(connection => connection.prepare(sql).get(...params) ?? null),
      all: () => query(connection => ({ results: connection.prepare(sql).all(...params) })),
      run: () => query(write, true),
      write
    };
  }
  return {
    prepare,
    batch: statements => query(connection => {
      connection.exec('BEGIN');
      try {
        const result = statements.map(statement => statement.write(connection));
        connection.exec('COMMIT');
        return result;
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    }, true)
  };
}
