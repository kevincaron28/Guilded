#!/bin/sh
exec node --no-warnings --experimental-transform-types --import /home/claude/lab/reg.mjs "$@"
