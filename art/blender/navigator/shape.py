import gzip
from pathlib import Path

source = Path(__file__).parent
v = []
groups = {}
for l in (source / "base.obj").open():
    if l.startswith("v "):
        v.append(list(map(float, l.split()[1:])))
    if l.startswith("g "):
        f = groups.setdefault(l.split()[1], [])
    if l.startswith("f "):
        f.append([int(a.split("/")[0]) - 1 for a in l.split()[1:]])
for age, w in [("old", 0.54), ("young", 0.46)]:
    for l in gzip.open(source / ("caucasian-male-" + age + ".target.gz")):
        i, *d = l.split()
        for j, a in enumerate(d):
            v[int(i)][j] += w * float(a)


heights = [v[i][1] for face in groups["body"] for i in face]
lo = min(heights)
k = 184 / (max(heights) - lo)
v = [(x * k, -z * k, (y - lo) * k) for x, y, z in v]
