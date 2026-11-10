// Простое хранилище в JSON-файле: без внешних зависимостей, атомарная запись
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'db.json');
fs.mkdirSync(path.join(DIR, 'demos'), { recursive: true });

const empty = { seq: 1, users: [], sessions: {}, leads: [], messages: [], jobs: [], settings: {} };
let db = fs.existsSync(FILE) ? { ...empty, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } : structuredClone(empty);

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}
function flush() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE);
}
const id = () => db.seq++;

process.on('SIGTERM', () => { flush(); process.exit(0); });
process.on('SIGINT', () => { flush(); process.exit(0); });

module.exports = { get db() { return db; }, save, flush, id, DIR };
