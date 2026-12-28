#!/bin/sh
# usage: OUT=name MODE=p all.sh rounds
printf '%s\n' warrior paladin hunter rogue priest shaman mage warlock druid | xargs -P4 -I{} ./run.sh measure.ts {} ${1:-2} 2>&1 | grep -i error | sort | uniq -c | head
