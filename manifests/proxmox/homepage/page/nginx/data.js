/* Answers /api/data: asks Gatus and VictoriaMetrics a fixed list of questions and passes on only
   what the page shows. Addresses and error texts from Gatus stay here. A part without an answer is null. */
const HOURS = 6;

async function get(r, path, args) {
  const reply = await r.subrequest('/source/' + path, { args: args });
  if (reply.status != 200) throw new Error(path + ' answered ' + reply.status);
  return JSON.parse(reply.responseText);
}

async function checks(r) {
  const list = await get(r, 'gatus/statuses', 'page=1&pageSize=1');
  return Promise.all(list.map(async function (e) {
    const last = e.results && e.results[e.results.length - 1];
    const check = { key: e.key, name: e.name, group: e.group, ok: last ? last.success : null, time: last ? Date.parse(last.timestamp) : null };
    if (check.ok === false && /^[\w-]+$/.test(e.key)) {
      try {
        const events = (await get(r, 'gatus/' + e.key + '/statuses', 'page=1&pageSize=1')).events;
        const down = events.filter(x => x.type == 'UNHEALTHY').pop();
        if (down) check.since = Date.parse(down.timestamp);
      } catch (_) { /* the failure counts without its start, too */ }
    }
    return check;
  }));
}

async function query(r, text) {
  return (await get(r, 'metrics/query', 'query=' + encodeURIComponent(text))).data.result;
}
async function curves(r, text) {
  const now = Math.floor(Date.now() / 1000);
  const reply = await get(r, 'metrics/query_range', 'start=' + (now - HOURS * 3600) + '&end=' + now + '&step=300&query=' + encodeURIComponent(text));
  const out = {};
  reply.data.result.forEach(s => { out[s.metric.node] = s.values.map(v => [v[0] * 1000, Number(v[1])]); });
  return out;
}
const values = (rows, name) => rows.map(x => ({ name: name(x.metric), value: Number(x.value[1]) }));

async function servers(r) {
  const answers = await Promise.all([
    curves(r, 'node_memory_working_set_bytes / on(node) machine_memory_bytes'),
    // The current number of cores for the whole curve, because it was not collected from the start
    curves(r, 'rate(node_cpu_usage_seconds_total[5m]) / on(node) machine_cpu_cores @ end()'),
  ]);
  const memory = answers[0], cpu = answers[1];
  return Object.keys(memory).sort().map(n => ({ name: n, memory: memory[n], cpu: cpu[n] || [] }));
}
// From here on only the home cluster: series of other clusters have the label "cluster"
async function memory(r) { return values(await query(r, 'sort_desc(topk(5, sum by (container) (container_memory_working_set_bytes{cluster="",container!=""})))'), m => m.container); }
async function volumes(r) { return values(await query(r, 'sort_desc(1 - kubelet_volume_stats_available_bytes{cluster=""} / kubelet_volume_stats_capacity_bytes)'), m => m.persistentvolumeclaim); }
async function disks(r) { return values(await query(r, 'sort_desc(container_fs_usage_bytes{cluster=""} / container_fs_limit_bytes)'), m => m.node); }
// Without current figures an empty answer would look like "no restarts"
async function restarts(r) {
  const answers = await Promise.all([
    query(r, 'count(container_start_time_seconds{cluster=""})'),
    query(r, 'sort_desc(sum by (namespace) (changes_prometheus(container_start_time_seconds{cluster=""}[24h])) > 0)'),
  ]);
  return answers[0].length ? values(answers[1], m => m.namespace) : [null];
}

async function all(r) {
  const parts = { checks: checks, servers: servers, memory: memory, volumes: volumes, disks: disks, restarts: restarts };
  const out = { time: Date.now() };
  await Promise.all(Object.keys(parts).map(async function (k) {
    try { out[k] = await parts[k](r); } catch (e) { r.error(k + ': ' + e.message); out[k] = null; }
  }));
  r.headersOut['Content-Type'] = 'application/json';
  r.return(200, JSON.stringify(out));
}

export default { all };
