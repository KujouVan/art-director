import test from 'node:test'
import assert from 'node:assert/strict'
import { collection, readStars, dateLabel } from '../src/model.ts'

const example = (id, title, updated, format = 'html', cover = 'preview') =>
  ({id, title, rawName: title, updated, format, cover})
const items = [
  {...example('ppt', '提案 10', 10, 'pptx'), rawName:'Source.PPTX'},
  example('b','提案 2',34),
  example('c','提案 2',12),
  example('d','封面待生成',35,'pptx',''),
]
const ids = rows => rows.map(row => row.id)

test('project order, filters, search and dates never overwrite native data', () => {
  const all = collection(items, new Set(), false, '', 'all', 'latest')
  assert.deepEqual(ids(all.visible), ['d','b','c','ppt'])
  assert.deepEqual(ids(all.recent), ['b','c','ppt'])
  const filtered = collection(items, new Set(),false,' 提案 ','html','oldest')
  assert.deepEqual(ids(filtered.visible), ['c','b'])
  assert.deepEqual(filtered.counts, { all:3, html:2, pptx:1 })
  assert.deepEqual(filtered.recent, [])
  assert.deepEqual(ids(collection(items,new Set(),false,'source','all','latest').visible), ['ppt'])
  assert.deepEqual(ids(items), ['ppt','b','c','d'])
  assert.equal(dateLabel(0), '')
  assert.equal(dateLabel(NaN),'')
  assert.equal(dateLabel(new Date(2026,0,2).valueOf()/1000),'2026.01.02')
})

test('starred items use project IDs, not names, and ignore missing projects', () => {
  const starred = readStars('["b","b",null,7,"ppt","missing"]')
  const sorted = collection(items,starred,true,'','all','name')
  assert.deepEqual(ids(sorted.visible),['b','ppt'])
  assert.deepEqual(sorted.counts,{ all:2, html:1, pptx:1 })
  for(const value of [null,'not-json','[]','{"x":1}']) assert.equal(readStars(value).size,0)
})

test('recent previews honor the active category even when sorted by name', () => {
  const many = Array.from({length:12}, (_,i) => example(String(i),String(i), i, i%2 ? 'html':'pptx'))
  assert.deepEqual(ids(collection(many,new Set(),false,'','html','name').recent), ['11','9','7','5','3'])
  assert.deepEqual(collection([],new Set(),false,'','all','latest').visible,[])
})
