// The rest of noanswer.js: the five of the shell's file commands that
// nothing on the screen waits on (fs_list, fs_copy, fs_remove, fs_mkdir,
// fs_place). Each silent for 40 s: Play starts, the save and the details
// write are done, nothing is said and nothing need be, its calls don't
// pile up. A change that made one of them something a save or the player
// waits on would fail here.
//   ./run-all.sh noanswer2
process.env.CHECK = '1';
process.env.CMDS = process.env.CMDS || 'fs_list,fs_copy,fs_remove,fs_mkdir,fs_place';
require('./safety/noanswer.js');
