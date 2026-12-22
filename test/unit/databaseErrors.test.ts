import { expect, it } from 'vitest';
import { mysqlCode } from '../../src/storage/sqlStore';

const wrapped = (extra: object) => Object.assign(new Error('Error in Forge SQL'), { code: 'SQL_EXECUTION_ERROR' }, extra);

it.each([
  ['the debug details', wrapped({ context: { debug: { code: 'ER_NO_SUCH_TABLE', errno: 1146 } } }), 'ER_NO_SUCH_TABLE'],
  ['the error number', wrapped({ context: { debug: { errno: 1062 } } }), 'ER_DUP_ENTRY'],
  ['the message alone', wrapped({ message: "Table 'app.deals' doesn't exist" }), 'ER_NO_SUCH_TABLE'],
  ['nothing it knows', wrapped({}), ''],
  ['no error at all', null, ''],
])('reads the database error from %s', (_name, error, code) => {
  expect(mysqlCode(error)).toBe(code);
});
