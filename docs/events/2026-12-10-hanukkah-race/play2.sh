#!/bin/bash
# plays a new team to the end by skipping stage 1 and the city, doing the contact and signal for real
G=PIAH25BedTHSYuefIKAe; U=wTYDwnEZP6MhGyaGINbumaYqKem1; R=$1
B="\"ownerUid\":\"$U\",\"gameId\":\"$G\",\"runId\":\"$R\""
node fake-team.mjs join $2 "$3" > w.out; TOK=$(grep -o 'C:[^ ]*\.tok' w.out | head -1); TID=$(grep -o 'uid [A-Za-z0-9]*' w.out | cut -d' ' -f2)
node ops.mjs startTeams "{\"gameId\":\"$G\",\"runId\":\"$R\"}" > /dev/null; sleep 3
act(){ node fake-team.mjs call "$TOK" getMyTeamState "{$B}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const x=JSON.parse(s);console.log(x.team.activeTaskId)})"; }
sk(){ node ops.mjs skipTaskForTeam "{\"gameId\":\"$G\",\"runId\":\"$R\",\"teamId\":\"$TID\",\"taskId\":\"$1\"}" > /dev/null; }
echo "TEAM $TID"; ORDER=""
while true; do X=$(act); case $X in contact) break;; lion|harp|door|gate|domes) ORDER="$ORDER $X"; sk $X;; *) echo "unexpected $X"; break;; esac; done
echo "stage1 order:$ORDER"
node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"contact\",\"lat\":31.78154,\"lng\":35.21793,\"accuracyMeters\":10,$B}" > /dev/null
echo "contact: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"contact\",\"code\":\"4721\",$B}" | tr -d '\n ')"
S=$(act); echo "signal: $S"
if [ "$S" = signalA ]; then SL=31.78155; SG=35.22286; CODE=231; else SL=31.78010; SG=35.22380; CODE=412; fi
node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"$S\",\"lat\":$SL,\"lng\":$SG,\"accuracyMeters\":10,$B}" > /dev/null
echo "wrong then right: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"$S\",\"code\":\"999\",$B}" | tr -d '\n ' | head -c 80) / $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"$S\",\"code\":\"$CODE\",$B}" | tr -d '\n ')"
sleep 2; C=""; for i in 1 2 3; do X=$(act); case $X in song|nick|teacher|news|petition|para) C="$C $X"; sk $X;; *) echo "after: $X"; break;; esac; done
echo "city missions given:$C"
node fake-team.mjs call "$TOK" getMyTeamState "{$B}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const x=JSON.parse(s);console.log('status',x.team.status??'-','finished',x.team.finishedAt??'-','| stages',x.team.stages.map(s=>s.status+'['+s.tasks.filter(t=>t.status!=='unassigned').map(t=>t.taskId+':'+t.status).join(',')+']').join(' '))})"
