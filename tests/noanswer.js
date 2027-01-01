// A command of the shell's that never answers: nothing waits without saying
// so (NOTES.md's question 3; desktop/AUDIT-stability.md, fix 7). The
// stability audit's measuring script (safety/noanswer.js) with its table as
// checks, for three commands that between them cover every outcome in it:
// fs_stat (Play can't start: it says so by 12 s), fs_write (the save waits:
// "Still saving" by 35 s, the log names the command), fs_rename (only the
// file's details wait). Each is silent for 40 s, so this takes about three
// and a half minutes of waiting on real clocks: marked "named" in
// topics.txt, run by name, when a change touches saving, the player's
// start or the shell's commands, and now and then (kr37, 1 Jan 2027).
//   ./run-all.sh noanswer          CMDS=fs_read node noanswer.js (with serve.sh) for another
process.env.CHECK = '1';
process.env.CMDS = process.env.CMDS || 'fs_stat,fs_write,fs_rename';
require('./safety/noanswer.js');
