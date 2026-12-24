import './support/isolation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHost } from './support/production-host.mjs';
const { studio: s } = loadHost();
const leaf = (name, matchName = name) => ({ name, matchName });
function group(name, matchName, children, native = true) {
  return { name, matchName, numProperties: children.length, property(key) {
    if (typeof key === 'number') return children[key - 1] || null;
    return native ? children.find(c => c.name === key || c.matchName === key) || null : null;
  } };
}
const radius = leaf('Radius', 'ADBE Radius');
const fx = group('Blur.v2', 'ADBE Box Blur2', [radius]);
const effects = group('Localized effects', 'ADBE Effect Parade', [fx]);
const position = leaf('Localized position', 'ADBE Position');
const transform = group('Localized transform', 'ADBE Transform Group', [position]);
const root = group('Layer', 'Layer', [effects]);
const native = root.property;
root.property = key => key === 'ADBE Transform Group' ? transform : native(key);
test('property contract: aliases, named-only layer groups, multi-level matchNames and Effects prefix', () => {
  for (const ref of ['position', 'ADBE Transform Group.ADBE Position', ['ADBE Transform Group', 'Localized position']]) assert.equal(s.resolveProperty(root, ref), position);
  for (const ref of ['Effects.ADBE Box Blur2.ADBE Radius', 'ADBE Effect Parade.ADBE Box Blur2.Radius', ['ADBE Effect Parade', 'Blur.v2', 1], [1, '#1', '#1']]) assert.equal(s.resolveProperty(root, ref), radius);
  assert.equal(s.resolveProperty(root, []), root);
  assert.equal(s.resolveProperty(root, 'ADBE Effect Parade'), effects);
});
test('property contract: literal dotted and numeric names, native precedence and duplicate first match', () => {
  const a = leaf('same'), b = leaf('same'), numeric = leaf('1'), dotted = leaf('A.B');
  const g = group('g', 'g', [a,b,numeric,dotted]);
  assert.equal(s.resolveProperty(g,['A.B']),dotted);
  assert.equal(s.resolveProperty(g,['1']),numeric);
  assert.equal(s.resolveProperty(g,[1]),a);
  assert.equal(s.resolveProperty(g,['same']),a);
  const fallback = group('g','g',[a,b],false);
  assert.equal(s.resolveProperty(fallback,['same']),a);
  const throwsName = {numProperties: 2, property(k) { if(typeof k === 'string') throw Error('name unavailable'); return [a,b][k-1]; }};
  assert.equal(s.resolveProperty(throwsName,['same']),a);
  g.property = k => typeof k === 'string' ? b : a;
  assert.equal(s.resolveProperty(g,['same']),b);
});
test('property contract: reject invalid paths and retain host error context', () => {
  for (const ref of ['', null, undefined, {}, [''], [0], [-1], [1.5], [NaN], [null], [undefined], [{}], ['#0'], 'Effects..Radius', '.Effects', 'missing', 'toString']) assert.throws(()=>s.resolveProperty(root,ref));
  assert.throws(()=>s.resolveProperty(null,'position'), /requires a layer/);
  assert.throws(()=>s.resolveProperty({property(){throw Error('host invalid object');}}, ['name']), /path broke/);
  assert.throws(()=>s.resolveProperty({property(k){if(typeof k==='number')throw Error('host index failure');return null;}, numProperties:1}, ['name']), /host index failure/);
  assert.throws(()=>s.resolveProperty(root,['ADBE Effect Parade','Blur.v2','Radius','child']), /path broke/);
});

test('opacity and stroke suggestions follow real children without redirecting writes', () => {
  const opacity = leaf('不透明度', 'ADBE Opacity');
  const layer = group('背景', 'ADBE AV Layer', [group('变换', 'ADBE Transform Group', [opacity])]);
  assert.equal(s.resolveProperty(layer, 'opacity'), opacity);
  assert.equal(s.resolveProperty(layer, 'ADBE Transform Group.ADBE Opacity'), opacity);
  assert.throws(() => s.resolveProperty(layer, 'ADBE Opacity'), /背景.*opacity.*ADBE Transform Group.ADBE Opacity/);
  assert.throws(() => s.resolveProperty(root, 'ADBE Opacity'), e => !e.message.includes('Use \'opacity\''));
  const widths = [];
  const width = { ...leaf('描边宽度', 'ADBE Vector Stroke Width'), propertyType: 1, setValue: v => widths.push(v) };
  const stroke = group('描边', 'ADBE Vector Graphic - Stroke', [width]);
  const { studio, context } = loadHost();
  context.PropertyType = { PROPERTY: 1 };
  for (const k of ['width', 'strokeWidth']) {
    assert.throws(() => studio.applyParamMap(stroke, { [k]: 12 }), /描边.*ADBE Vector Stroke Width/);
  }
  assert.deepEqual(widths, []);
  studio.applyParamMap(stroke, { 'ADBE Vector Stroke Width': 12 });
  assert.deepEqual(widths, [12]);
});
