audioEl.muted = true;  // silent: it is night, and a muted player still reads and decodes
window.__press = (re)=>{ const b = [...document.querySelectorAll('.modal button, .modal-actions button')].find(b=> b.offsetParent !== null && new RegExp(re).test(b.textContent.trim())); if(b) b.click(); return !!b; };
window.__buttons = ()=> [...document.querySelectorAll('.modal button')].filter(b=> b.offsetParent !== null).map(b=> b.textContent.trim());
window.__quiet = ()=> ({ops: [...activeOps.values()].map(o=> o.text), conv: convertQueue.length, convRun: !!convertRunning, imp: !!importOn, writing: detailsWritingNow.size, up: !!sharedUploading, sync: sharedStatus.state, due: root.library.filter(t=> t.printDue).length, modal: __buttons()});
