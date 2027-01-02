"""DeskReset v0.1 — start with python app.py; no external dependencies."""
import os
import queue
import tempfile
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from pathlib import Path
import core

BG="#f4f6f7"; WHITE="#ffffff"; TEXT="#16242c"; MUTED="#62737e"; GREEN="#087f75"; LINE="#d7e0e5"
def human(n):
    for unit in ("B","KB","MB","GB","TB"):
        if n < 1024 or unit=="TB": return f"{n:.0f} {unit}" if unit=="B" else f"{n:.1f} {unit}"
        n/=1024

class App:
    def __init__(self,root):
        self.root=root; self.path=None; self.entries=[]; self.errors=[]; self.busy=False
        self.q=queue.Queue(); self.selected=set()
        root.title("DeskReset • A cleaner folder");root.geometry("1120x730");root.minsize(900,610);root.configure(bg=BG)
        style=ttk.Style(root);style.theme_use("clam")
        style.configure("Treeview",background=WHITE,fieldbackground=WHITE,foreground=TEXT,rowheight=34,font=("Segoe UI",10),borderwidth=0)
        style.configure("Treeview.Heading",background="#edf2f4",foreground=TEXT,font=("Segoe UI",10,"bold"),padding=8)
        style.map("Treeview",background=[("selected","#d4f1eb")],foreground=[("selected",TEXT)])
        style.configure("TButton",font=("Segoe UI",10,"bold"),padding=(14,9),background=WHITE,foreground=TEXT,borderwidth=1)
        style.configure("Accent.TButton",background=GREEN,foreground=WHITE)
        style.map("Accent.TButton",background=[("active","#06675f"),("disabled","#a8b8b6")],foreground=[("disabled","#e5eeee")])
        head=tk.Frame(root,bg=WHITE,padx=27,pady=17);head.pack(fill="x")
        tk.Label(head,text="◈  DeskReset",font=("Segoe UI",23,"bold"),bg=WHITE,fg=TEXT).pack(side="left")
        tk.Label(head,text="LOCAL-FIRST  •  BETA",font=("Segoe UI",9,"bold"),bg="#e6f5ee",fg=GREEN,padx=12,pady=6).pack(side="right")
        body=tk.Frame(root,bg=BG,padx=26,pady=17);body.pack(fill="both",expand=True)
        tk.Label(body,text="Make space for clarity.",font=("Segoe UI",22,"bold"),bg=BG,fg=TEXT).pack(anchor="w")
        tk.Label(body,text="Preview → organize → undo. Your files stay on your device.",font=("Segoe UI",11),bg=BG,fg=MUTED).pack(anchor="w",pady=(2,15))
        controls=tk.Frame(body,bg=WHITE,padx=15,pady=12);controls.pack(fill="x")
        self.choose=ttk.Button(controls,text="Choose folder",style="Accent.TButton",command=self.choose_folder);self.choose.pack(side="left")
        self.demo=ttk.Button(controls,text="Try sample folder",command=self.demo_folder);self.demo.pack(side="left",padx=7)
        self.refresh=ttk.Button(controls,text="Rescan",command=self.scan);self.refresh.pack(side="left")
        self.pathlabel=tk.Label(controls,text="No folder selected",bg=WHITE,fg=MUTED,font=("Segoe UI",10),anchor="w",wraplength=480,justify="left");self.pathlabel.pack(side="left",padx=15,fill="x",expand=True)
        stats=tk.Frame(body,bg=BG);stats.pack(fill="x",pady=13)
        self.values=[]
        for title in ["FILES TO ORGANIZE","CATEGORIES","IDENTICAL FILES","TOTAL SIZE"]:
            card=tk.Frame(stats,bg=WHITE,padx=17,pady=12);card.pack(side="left",fill="x",expand=True,padx=(0,8))
            tk.Label(card,text=title,font=("Segoe UI",9,"bold"),fg=MUTED,bg=WHITE).pack(anchor="w")
            l=tk.Label(card,text="—",font=("Segoe UI",21,"bold"),fg=TEXT,bg=WHITE);l.pack(anchor="w");self.values.append(l)
        tools=tk.Frame(body,bg=BG);tools.pack(fill="x",pady=(0,8))
        tk.Label(tools,text="Preview",bg=BG,fg=TEXT,font=("Segoe UI",14,"bold")).pack(side="left")
        self.selection_label=tk.Label(tools,text="0 checked",bg=BG,fg=MUTED);self.selection_label.pack(side="left",padx=12)
        self.all=ttk.Button(tools,text="Select all",command=lambda:self.set_all(True));self.all.pack(side="right",padx=4)
        self.none=ttk.Button(tools,text="Select none",command=lambda:self.set_all(False));self.none.pack(side="right")
        table=tk.Frame(body,bg=WHITE);table.pack(fill="both",expand=True)
        cols=("checked","name","category","size","duplicate","target")
        self.tree=ttk.Treeview(table,columns=cols,show="headings",selectmode="browse")
        for c,h,w in zip(cols,["Move?","File name","Category","Size","Duplicate status","Destination"],[60,240,112,90,145,270]):
            self.tree.heading(c,text=h);self.tree.column(c,width=w,minwidth=45,stretch=c in ("name","target"))
        ys=ttk.Scrollbar(table,orient="vertical",command=self.tree.yview);self.tree.configure(yscrollcommand=ys.set)
        self.tree.pack(side="left",fill="both",expand=True);ys.pack(side="right",fill="y")
        self.tree.bind("<ButtonRelease-1>",self.toggle)
        self.tree.bind("<space>",self.toggle_keyboard)
        foot=tk.Frame(body,bg=BG);foot.pack(fill="x",pady=(14,0))
        self.status=tk.Label(foot,text="Choose a folder or try the safe demo.",font=("Segoe UI",10),bg=BG,fg=MUTED,wraplength=650,justify="left",anchor="w");self.status.pack(side="left",fill="x",expand=True)
        self.undo_btn=ttk.Button(foot,text="Undo last session",command=self.undo);self.undo_btn.pack(side="right",padx=(7,0))
        self.apply_btn=ttk.Button(foot,text="Organize selected",style="Accent.TButton",command=self.apply);self.apply_btn.pack(side="right")
        tk.Label(body,text="No automatic deletion • Duplicate files are flagged, never removed • Only top-level normal files • No overwrite",bg=BG,fg=MUTED,font=("Segoe UI",9)).pack(anchor="w",pady=(10,0))
        self.update_buttons();root.after(100,self.poll);root.protocol("WM_DELETE_WINDOW",self.close)

    def close(self):
        if self.busy:messagebox.showinfo("DeskReset","Wait for the current operation to finish before closing.")
        else:self.root.destroy()
    def update_buttons(self):
        for x in (self.choose,self.demo,self.refresh,self.all,self.none,self.undo_btn,self.apply_btn):
            x.configure(state="disabled" if self.busy else "normal")
        if not self.busy:
            if not self.path:self.refresh.configure(state="disabled");self.undo_btn.configure(state="disabled")
            if not self.selected:self.apply_btn.configure(state="disabled")
    def choose_folder(self):
        path=filedialog.askdirectory(title="Choose a folder to preview",mustexist=True)
        if path:self.path=Path(path);self.scan()
    def demo_folder(self):
        path=Path(tempfile.mkdtemp(prefix="DeskReset-demo-"))
        for name,data in {"lecture-notes.txt":"Demo lecture notes","budget.csv":"item,cost\nExample,50","readme-copy.txt":"Demo lecture notes","photo-description.txt":"Demo photo description","draft.html":"<h1>Demo</h1>"}.items():
            (path/name).write_text(data,encoding="utf-8")
        self.path=path;self.scan()
    def run(self,job,on_done,notice):
        if self.busy:return
        self.busy=True;self.update_buttons();self.status.configure(text=notice)
        def work():
            try:self.q.put(("done",on_done,job()))
            except Exception as exc:self.q.put(("error",None,str(exc)))
        threading.Thread(target=work,daemon=True).start()
    def poll(self):
        try:
            while True:
                kind,on_done,value=self.q.get_nowait()
                if kind=="progress": self.status.configure(text=value)
                else:
                    self.busy=False
                    if kind=="error":self.status.configure(text=value);messagebox.showerror("DeskReset",value)
                    else:on_done(value)
                    self.update_buttons()
        except queue.Empty:pass
        self.root.after(100,self.poll)
    def scan(self):
        if not self.path:return
        p=self.path;self.entries=[];self.selected=set();self.render()
        self.pathlabel.configure(text=str(p))
        self.run(lambda:core.scan(p,progress=lambda s:self.q.put(("progress",None,s))),self.scanned,"Scanning only top-level files…")
    def scanned(self,result):
        self.path,self.entries,self.errors=result
        self.selected=set(range(len(self.entries)))
        self.render();self.status.configure(text=f"Preview ready: {len(self.entries)} file(s), {len(self.errors)} warning(s). Nothing moved.")
        if self.errors:messagebox.showwarning("Scan warnings","\n".join(self.errors[:12]))
    def render(self):
        self.tree.delete(*self.tree.get_children())
        for i,e in enumerate(self.entries):
            self.tree.insert("", "end",iid=str(i),values=("✓" if i in self.selected else "—",e.name,e.category,human(e.size),e.duplicate or "Unique / not matched",e.target))
        selected=[self.entries[i] for i in self.selected]
        for label,value in zip(self.values,[str(len(selected)),str(len(set(e.category for e in selected))),str(sum(bool(e.duplicate) for e in self.entries)),human(sum(e.size for e in selected))]):label.configure(text=value)
        self.selection_label.configure(text=f"{len(self.selected)} checked")
        self.update_buttons()
    def toggle(self,event):
        if self.busy or self.tree.identify_column(event.x)!="#1":return
        row=self.tree.identify_row(event.y)
        if row:self.toggle_row(int(row))
    def toggle_keyboard(self,event):
        if not self.busy and self.tree.selection():self.toggle_row(int(self.tree.selection()[0]))
        return "break"
    def toggle_row(self,i):
        if i in self.selected:self.selected.remove(i)
        else:self.selected.add(i)
        self.render()
    def set_all(self,yes):
        if self.busy:return
        self.selected=set(range(len(self.entries))) if yes else set();self.render()
    def apply(self):
        if self.busy or not self.selected:return
        chosen=[self.entries[i] for i in sorted(self.selected)];p=self.path
        if not messagebox.askyesno("Confirm organization",f"Move {len(chosen)} selected files into '{core.OUT}' inside:\n\n{p}\n\nNo overwrite or duplicate deletion. Keep the local move journal for Undo. Proceed?"):return
        self.run(lambda:core.apply(p,chosen),lambda r:self.finished(r,"Moved"),"Moving selected files…")
    def undo(self):
        if self.busy or not self.path:return
        p=self.path
        if not messagebox.askyesno("Confirm undo",f"Restore the last organization session in:\n\n{p}\n\nChanged files or occupied original names will be left untouched."):return
        self.run(lambda:core.undo(p),lambda r:self.finished(r,"Restored"),"Undoing the last session…")
    def finished(self,result,verb):
        n,errors=result
        messagebox.showinfo("DeskReset",f"{verb} {n} file(s)."+("\n\nWarnings:\n"+"\n".join(errors[:12]) if errors else "\nNo warnings."))
        self.scan()

if __name__=="__main__":
    root=tk.Tk();App(root);root.mainloop()
