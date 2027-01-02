// A command of the shell's that never answers: nothing waits without saying
// so (NOTES.md's question 3; desktop/AUDIT-stability.md, fix 7). The
// stability audit's measuring script (safety/noanswer.js) with its table as
// checks. This is the four commands that something waits on: fs_stat and
// fs_read (Play can't start: it says so by 12 s), fs_write (the save waits:
// "Still saving" by 35 s, the log names the command), fs_rename (only the
// file's details wait). noanswer2.js is the other five, which nothing
// waits on. Each command is silent for 40 s on real clocks, a minute or so
// each with its setting up, so the nine are two tests: each under
// run-all.sh's ten minutes, and in different parts of a run side by side.
// In the full run since 1 Jan 2027 (kr37: the whole of it, and the run's
// length is for running side by side to cure).
//   ./run-all.sh noanswer          CMDS=fs_read node noanswer.js (with serve.sh) for one
process.env.CHECK = '1';
process.env.CMDS = process.env.CMDS || 'fs_stat,fs_read,fs_write,fs_rename';
require('./safety/noanswer.js');
