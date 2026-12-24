# run.sh dir name pictures newboard rom : one run of the bench, log and pictures in dir
cd BENCH/$1; exec ./obj/Vchromatic ${5:-/dev/null} $3 $2 $4 > $2.txt 2>&1
