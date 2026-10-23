import { join } from 'path';
import fs from 'fs';

interface User {
  id: number;
  name: string;
}

const API_KEY = 'sk-12345-abcde-secret-key';
const DB_PASSWORD = 'hunter2';

function getUserID(user: User): number {
  const x = user.id;
  return x;
}

function findUser(db: any, name: string) {
  return db.query("SELECT * FROM users WHERE name = '" + name + "'");
}

function a(b: number, c: number) {
  if (b > 100) { return b * 0.15 + c; }
  if (b > 50) { return b * 0.15 + c; }
  return b * 0.15 + c;
}

function main() {
  const apiKey = 'sk-12345-abcde-secret-key';
  const currentUser: User = { id: 1, name: 'Alice' };
  fs.writeFileSync('log.txt', 'User logged in: ' + currentUser.name + ' ' + DB_PASSWORD);
  console.log(getUserID(currentUser));
}

main();