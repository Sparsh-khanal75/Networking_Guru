"""Recomputes the answer to every question that states a prefix, using Python's ipaddress."""
import ipaddress, json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent / 'site/content'
n = bad = 0
for f in sorted(root.glob('week-*.json')):
    for d in json.loads(f.read_text()):
        for q in d['qs']:
            s, a = q['q'], q['o'][q['a']]
            m = re.search(r'(\d+\.\d+\.\d+\.\d+)/(\d+)', s)
            want = None
            if m:
                net = ipaddress.ip_network(m[0], strict=False)
                if re.search(r'broadcast address of', s): want = str(net.broadcast_address)
                elif re.search(r'network address of|which network does', s, re.I): want = str(net.network_address)
                elif re.search(r'last usable host', s): want = str(net.broadcast_address - 1)
                elif re.search(r'first usable host', s): want = str(net.network_address + 1)
            m2 = re.search(r'How many usable hosts does a /(\d+)', s)
            if m2: want = str(2 ** (32 - int(m2[1])) - 2)
            m3 = re.search(r'What is the mask for /(\d+)', s)
            if m3: want = str(ipaddress.ip_network('0.0.0.0/' + m3[1]).netmask)
            m4 = re.search(r'How many /(\d+) \w+ .*?/(\d+)', s)
            if m4: want = str(2 ** abs(int(m4[1]) - int(m4[2])))
            if want is None: continue
            n += 1
            if a.replace(',', '') != want:
                bad += 1; print('CHECK', q['id'], s, '| given', a, '| computed', want)
print(f'{n} subnet answers recomputed, {bad} mismatch(es)')
raise SystemExit(bad > 0)
