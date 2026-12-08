import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { buildReport } from '../src/report.ts';

// Read the archive independently and validate checksums with Node's zlib.
function readParts(bytes) {
  const buffer = Buffer.from(bytes);
  const end = buffer.length - 22;
  assert.equal(buffer.readUInt32LE(end), 0x06054b50);
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const parts = {};
  for (let i = 0; i < count; i++) {
    assert.equal(buffer.readUInt32LE(at), 0x02014b50);
    assert.equal(buffer.readUInt16LE(at + 10), 0);
    const len = buffer.readUInt32LE(at + 24), nameLen = buffer.readUInt16LE(at + 28);
    const name = buffer.subarray(at + 46, at + 46 + nameLen).toString('utf8');
    const offset = buffer.readUInt32LE(at + 42);
    assert.equal(buffer.readUInt32LE(offset), 0x04034b50);
    const dataStart = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28);
    const data = buffer.subarray(dataStart, dataStart + len);
    assert.equal(crc32(data), buffer.readUInt32LE(at + 16));
    parts[name] = data.toString('utf8');
    at += 46 + nameLen + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  assert.equal(at, end);
  return parts;
}

test('DOCX is a valid package with Cyrillic, Word relationships and repeatable headers', () => {
  const p = readParts(buildReport('Защита приложения', [{title:'План',headers:['Угроза','Ущерб'],rows:[['SQL-инъекция',100],['DDoS',0]]}], new Date('2026-12-07T12:00:00Z')));
  assert.equal(Object.keys(p).length, 5);
  assert.match(p['_rels/.rels'], /Target="word\/document.xml"/);
  assert.match(p['word/document.xml'], /Защита приложения/);
  assert.match(p['word/document.xml'], /15:00:00 МСК/);
  assert.match(p['word/document.xml'], /<w:tblHeader\/>/);
  assert.match(p['word/document.xml'], /<w:t xml:space="preserve">0<\/w:t>/);
});

test('DOCX treats imported text as text and removes invalid XML controls', () => {
  const p = readParts(buildReport('<bad>&"', [{title:'A&B',text:'<img src=x onerror=alert(1)>\u0000\nВторая строка',rows:[['<script>',2.5]]}]));
  const xml = p['word/document.xml'];
  assert.ok(xml.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!xml.includes('<script>'));
  assert.ok(!xml.includes('\u0000'));
  assert.ok(xml.includes('Вторая строка'));
  assert.ok(xml.includes('&lt;bad&gt;&amp;&quot;'));
});

test('DOCX handles empty sections and long tables without truncation', () => {
  const rows = Array.from({length:180},(_,i)=>['План '+i, i*10]);
  const xml = readParts(buildReport('Отчёт', [{title:'Пустая секция'},{title:'Матрица',headers:['План','Ущерб'],rows}]))['word/document.xml'];
  assert.equal((xml.match(/<w:tr>/g)||[]).length,181);
  assert.ok(xml.includes('План 179'));
});
