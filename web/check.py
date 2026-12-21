import sys, json, math, subprocess
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent.resolve()))
from dashboard import calculate

def compare(a,b):
    if isinstance(a,dict):
        assert a.keys()==b.keys()
        for k in a: compare(a[k],b[k])
    elif isinstance(a,list):
        assert len(a)==len(b)
        for x,y in zip(a,b): compare(x,y)
    elif isinstance(a,float):
        assert math.isclose(a,b,abs_tol=1e-7,rel_tol=1e-10),(a,b)
    else: assert a==b,(a,b)
for rate,cost,shape,trials in [(.05,6,5,1000),(.08,9.5,3.5,100),(0,0,2,100),(1,100,10,100),(.2,5,2,100)]:
    inputs=dict(discrepancy_rate=rate,review_cost=cost,score_shape=shape,trials=trials)
    js=json.loads(subprocess.check_output(['node','-e','console.log(JSON.stringify(require("./web/simulation.js")('+json.dumps(inputs)+')))']))
    compare(js,calculate(inputs))
    print('Verified',inputs)
