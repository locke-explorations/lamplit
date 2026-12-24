import sys; sys.path.insert(0,'APYCULA')
from apycula import gowin_pack
sys.argv=['gowin_pack']+sys.argv[1:]
gowin_pack.main()
