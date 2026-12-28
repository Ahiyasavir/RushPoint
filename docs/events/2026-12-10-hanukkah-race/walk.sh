#!/bin/bash
# usage: walk.sh <runId> <code> <name>   -> plays one test team through stage 1 and 2
G=PIAH25BedTHSYuefIKAe; U=wTYDwnEZP6MhGyaGINbumaYqKem1; R=$1
B="\"ownerUid\":\"$U\",\"gameId\":\"$G\",\"runId\":\"$R\""
if [ -z "$TOK" ]; then node fake-team.mjs join $2 "$3" > w.out; TOK=$(grep -o 'C:[^ ]*\.tok' w.out | head -1); TID=$(grep -o 'uid [A-Za-z0-9]*' w.out | cut -d' ' -f2); sleep 32; fi
st(){ node fake-team.mjs call "$TOK" getMyTeamState "{$B}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const x=JSON.parse(s);const a=x.activeStageTasks.filter(t=>t.arrivalPending||x.team.activeTaskId===t.id);console.log('active:',x.team.activeTaskId,'| stages:',x.team.stages.map(s=>s.status+'['+s.tasks.map(t=>t.taskId+':'+t.status).join(',')+']').join(' '))})"; }
echo "TEAM $TID"; st
X=$(node fake-team.mjs call "$TOK" getMyTeamState "{$B}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).team.activeTaskId))")
echo "stage1 mission: $X"
declare -A LAT=( [lion]=31.78036 [harp]=31.78066 [door]=31.78351 [gate]=31.78041 [domes]=31.78155 )
declare -A LNG=( [lion]=35.22178 [harp]=35.21946 [door]=35.21977 [gate]=35.22046 [domes]=35.22286 )
echo "far:  $(node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"$X\",\"lat\":31.7840,\"lng\":35.2150,\"accuracyMeters\":10,$B}" | tr -d '\n ')"
echo "near: $(node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"$X\",\"lat\":${LAT[$X]},\"lng\":${LNG[$X]},\"accuracyMeters\":10,$B}" | tr -d '\n ')"
echo "skip: $(node ops.mjs skipTaskForTeam "{\"gameId\":\"$G\",\"runId\":\"$R\",\"teamId\":\"$TID\",\"taskId\":\"$X\"}" | tr -d '\n ')"
sleep 2; st
echo "contact arrive: $(node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"contact\",\"lat\":31.78154,\"lng\":35.21793,\"accuracyMeters\":10,$B}" | tr -d '\n ')"
echo "contact wrong: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"contact\",\"code\":\"1111\",$B}" | tr -d '\n ' | head -c 200)"
echo "contact right: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"contact\",\"code\":\"4721\",$B}" | tr -d '\n ' | head -c 200)"
sleep 2; st
S=$(node fake-team.mjs call "$TOK" getMyTeamState "{$B}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).team.activeTaskId))")
echo "signal mission: $S"
if [ "$S" = signalA ]; then SL=31.78155; SG=35.22286; CODE=231; else SL=31.78010; SG=35.22380; CODE=412; fi
echo "arrive: $(node fake-team.mjs call "$TOK" reportArrival "{\"taskId\":\"$S\",\"lat\":$SL,\"lng\":$SG,\"accuracyMeters\":10,$B}" | tr -d '\n ')"
echo "signal wrong: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"$S\",\"code\":\"999\",$B}" | tr -d '\n ' | head -c 200)"
echo "signal right after wrong: $(node fake-team.mjs call "$TOK" verifyStationCode "{\"taskId\":\"$S\",\"code\":\"$CODE\",$B}" | tr -d '\n ' | head -c 200)"
