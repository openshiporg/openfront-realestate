const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, ports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const out = {};
  Function('exports', 'require', outputText)(out, id => ports[id] ?? (id === 'react/jsx-runtime' ? require(id) : {}));
  return out;
}

const start = '2027-01-03T06:30:00.000Z';
const row = { id: 'visit7', scheduledStart: start, lead: { name: 'Alex' }, property: { addressLine1: 'Oak' } };
const workspace = '/dashboard/platform/showings';
const common = { react: React, 'next/link': { default: 'a' } };
const local = load('features/platform/showings/components/LocalDateTime.tsx', common);

async function today(count, rows, canManageShowings = true) {
  const { HomePage } = load('features/dashboard/screens/HomePage/index.tsx', {
    ...common,
    '../../components/PageContainer': { PageContainer: 'main' },
    '../../actions': { getAdminMetaAction: async () => ({ success: true, data: { lists: [{}] } }),
      getListCounts: async () => ({ success: true, data: {} }) },
    '../../lib/config': load('features/dashboard/lib/config.ts'),
    '@/features/platform/showings/components/LocalDateTime': local,
    '@/features/platform/lib/records': { getViewerPermissions: async () => ({ canManageShowings, canManageLeads: true }) },
    '@/features/dashboard/lib/keystoneClient': { keystonePartialQuery: async query => {
      if (query.includes('DashboardWorkQueue')) return { success: true, data: { newLeads: 3, toConfirm: count },
        failedFields: count === null ? ['toConfirm'] : [] };
      return { success: true, data: { showings: rows, leads: [{ id: 'lead8', name: 'Blair', createdAt: start }] },
        failedFields: rows === null ? ['showings'] : [] };
    } },
  });
  const page = await HomePage();
  const [queue, waiting] = React.Children.toArray(page.props.children.props.children);
  return React.createElement(React.Fragment, null, await queue.type(), await waiting.type());
}

test('a failed count keeps the showing workspace reachable without guessing from preview rows', async () => {
  const html = renderToStaticMarkup(await today(null, [row]));
  const queue = html.split('</section>')[0];
  assert.ok(queue.includes('href="' + workspace + '"'));
  assert.match(queue, /Count unavailable/);
  assert.ok(html.includes('href="' + workspace + '/visit7"'));
  assert.match(html, /Blair/);
});

test('showing timestamps identify the viewer zone and preserve the appointment instant', async () => {
  const date = queueTime(await today(1, [row]));
  assert.equal(date.value, start);
  assert.equal(date.options.timeZoneName, 'short');
});

function queueTime(element) {
  const children = React.Children.toArray(element?.props?.children);
  if (element?.type === local.LocalDateTime) return element.props;
  return children.map(queueTime).find(Boolean);
}

test('failed previews retain the count and a route back, unlike a successful empty read', async () => {
  const html = renderToStaticMarkup(await today(7, null));
  assert.match(html, />7<.*Showings to confirm/);
  assert.match(html, /Showing requests unavailable/);
  assert.match(html, /Blair/);
  const empty = renderToStaticMarkup(await today(0, []));
  assert.match(empty, />0<.*Showings to confirm/);
  assert.doesNotMatch(empty, /unavailable|waiting-showings/);
  assert.doesNotMatch(renderToStaticMarkup(await today(null, null, false)), /showings|unavailable/i);
});
