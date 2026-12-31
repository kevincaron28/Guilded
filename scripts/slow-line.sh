#!/usr/bin/env bash
# slow-line.sh KBIT MS: this runner's downloads at that speed and delay; 0 takes it off
dev=$(ip route show default | awk '{print $5; exit}')
tc qdisc del dev $dev ingress 2>/dev/null; tc qdisc del dev ifb0 root 2>/dev/null
[ "$1" = 0 ] && exit 0
if modprobe ifb numifbs=1 2>/dev/null && ip link set ifb0 up; then
  tc qdisc add dev $dev ingress && tc filter add dev $dev parent ffff: protocol all u32 match u32 0 0 action mirred egress redirect dev ifb0 && tc qdisc add dev ifb0 root netem delay ${2}ms rate ${1}kbit limit 2000 && echo "ifb on $dev" && exit 0
fi
tc qdisc del dev $dev ingress 2>/dev/null
tc qdisc add dev $dev ingress && tc filter add dev $dev parent ffff: protocol all u32 match u32 0 0 police rate ${1}kbit burst 60k drop flowid :1 && echo "police on $dev"
