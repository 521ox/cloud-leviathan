"""Run one isolated Cycles job at a time, then encode that domain for the browser."""
import argparse
from pathlib import Path
import os
import subprocess

root=Path(__file__).resolve().parents[2]
domains=('leviathan','fortress','core','islands','starfall','captain')
parser=argparse.ArgumentParser()
parser.add_argument('--domain',action='append',choices=domains)
parser.add_argument('--compress-only',action='store_true')
args,options=parser.parse_known_args()
blender=os.environ.get('BLENDER_BIN','blender')
for domain in args.domain or domains:
    target=root/'art/bakes'/domain
    if not args.compress_only:
        script='navigator/bake.py' if domain=='captain' else 'produce.py'
        threads=['-t','4'] if domain=='captain' else []
        subprocess.run([blender,'--background','--factory-startup',*threads,'--python-exit-code','1',
                        '--python','art/blender/'+script,'--','--domain',domain,'--out',str(target),*options],
                       cwd=root,check=True)
    subprocess.run(['node','art/bake.mjs',str(target)],cwd=root,check=True)
