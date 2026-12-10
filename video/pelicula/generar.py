#!/usr/bin/env python3
"""Escribe la película: escenas (compositions/*.html), index.html y la mezcla de audio.
Colores: la paleta 'noche' de src/config/marca.ts. Uso: python3 generar.py [--audio]"""
import math, random, re, subprocess, sys
IND,TER,CLA,DUR,VER='#121037','#d07b47','#daebf3','#f0a674','#2f8f6b'
CSS=f'''@font-face{{font-family:'Archivo';src:url('assets/fonts/archivo.woff2') format('woff2');font-weight:400 900}}
@font-face{{font-family:'Caveat';src:url('assets/fonts/caveat.woff2') format('woff2');font-weight:500 700}}
#root{{position:absolute;inset:0;overflow:hidden;background:{IND};color:{CLA};font-family:'Archivo',sans-serif}}
.aro{{position:absolute;width:1180px;height:1180px;border-radius:50%;border:34px solid {TER};opacity:.16}}
.panel{{position:absolute;overflow:hidden;border-radius:22px;background:{CLA};outline:2px solid rgba(218,235,243,.22);box-shadow:0 30px 80px rgba(3,2,20,.55)}}
.z{{position:absolute;inset:0}}
.panel video,.cel video{{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}}
.cel{{position:absolute;overflow:hidden;border-radius:46px;background:#05041c;border:8px solid #05041c;outline:3px solid {TER};box-shadow:0 30px 80px rgba(3,2,20,.6)}}
.txt{{position:absolute;font-weight:800;font-size:50px;line-height:1.12;letter-spacing:-.015em;display:flex;align-items:center;gap:22px}}
.txt i{{flex:none;width:22px;height:22px;background:{TER}}}
.w{{display:inline-block}}.r{{color:{DUR}}}
.chip{{position:absolute;display:flex;align-items:center;justify-content:center;height:54px;padding:0 28px;border-radius:99px;font-weight:800;font-size:28px;white-space:nowrap}}
.chip.wa{{background:{VER};color:#f0fdf7}}.chip.bk{{background:{TER};color:{IND}}}
.burb{{position:absolute;left:1010px;width:862px;padding:34px 40px 38px;border-radius:34px 34px 34px 10px;background:{CLA};color:{IND};font-weight:600;font-size:42px;line-height:1.24;letter-spacing:-.01em;box-shadow:0 34px 90px rgba(3,2,20,.7)}}
.burb u{{display:flex;align-items:center;gap:14px;text-decoration:none;font-weight:800;font-size:30px;color:{VER};margin-bottom:14px}}
.burb u::before{{content:"";width:22px;height:22px;border-radius:50%;background:{VER}}}
.burb strong{{font-weight:900;background:#f6d9c4;border-radius:10px;padding:0 8px;margin:0 -3px}}
.gran{{position:absolute;font-weight:900;letter-spacing:-.035em}}
.ondas{{position:absolute;inset:0;width:1920px;height:1080px}}.ondas circle{{fill:none;stroke:{TER};stroke-width:26}}
.saldo{{position:absolute;left:96px;top:600px;width:470px;height:262px;padding:26px 36px;border-radius:28px;background:{IND};border:4px solid {TER};box-shadow:0 30px 80px rgba(3,2,20,.7)}}
.saldo p{{font-weight:800;font-size:34px;opacity:.8}}.ven{{height:150px;overflow:hidden;margin-top:6px}}.ven span{{display:block;height:150px;line-height:150px;font-weight:900;font-size:136px;letter-spacing:-.04em}}.ven span+span{{color:{DUR}}}
'''
escenas=[]; efectos=[]; ahora=0
def escena(id,dur,html,js,css=''):
    global ahora
    open(f'compositions/{id}.html','w').write(f'<template>\n<style>\n{CSS}{css}</style>\n<div id="root" data-composition-id="{id}" data-width="1920" data-height="1080">\n{html}\n</div>\n<script>\nconst tl = gsap.timeline({{ paused: true }});\n{js}\nwindow.__timelines["{id}"] = tl;\n</script>\n</template>\n')
    escenas.append((id,ahora,dur)); ahora=round(ahora+dur,3)
def fx(t,n,v): efectos.append((round(ahora+t,3),n,v))     # se llama antes de escena()
def vid(id,f,t,d,tr=1): return f'      <video id="{id}" class="clip" src="assets/media/{f}.mp4" data-start="{t}" data-duration="{round(d,3)}" data-track-index="{tr}" muted playsinline></video>'
def palabras(s):
    o=[];r=False
    for tok in re.findall(r'<b>|</b>|<br>|[^\s<]+',s):
        if tok=='<b>': r=True
        elif tok=='</b>': r=False
        elif tok=='<br>': o.append('<br>')
        else: o.append(f'<span class="w{" r" if r else ""}">{tok}</span>')
    return ' '.join(o)
def entra(sel,t,y=34,st=.035): return f'tl.fromTo("{sel} .w",{{opacity:0,y:{y}}},{{opacity:1,y:0,duration:.32,ease:"power3.out",stagger:{st}}},{t});'
def texto(id,t,d,s,estilo):
    return (f'  <div id="{id}" class="clip" data-start="{t}" data-duration="{round(d,3)}" data-track-index="3"><div id="{id}-in" class="txt" style="{estilo}"><i id="{id}-q"></i><span>{palabras(s)}</span></div></div>',
            f'tl.fromTo("#{id}-q",{{scale:0,rotation:-90}},{{scale:1,rotation:0,duration:.35,ease:"back.out(2)"}},{t});\n'+entra('#'+id,t))
def titulo(id,t,d,s,estilo): return (f'  <div id="{id}" class="clip" data-start="{t}" data-duration="{round(d,3)}" data-track-index="3"><h1 class="gran" style="{estilo}">{palabras(s)}</h1></div>',entra('#'+id,t,60,.05))
def chip(id,t,d,cl,s,x,y): return (f'  <div id="{id}" class="clip" data-start="{t}" data-duration="{round(d,3)}" data-track-index="4"><div id="{id}-in" class="chip {cl}" style="left:{x}px;top:{y}px" data-layout-allow-overlap>{s}</div></div>',
            f'tl.fromTo("#{id}-in",{{opacity:0,scale:.5}},{{opacity:1,scale:1,duration:.32,ease:"back.out(2.2)"}},{t});')
def burbuja(id,t,d,s,top):
    fx(t+.05,'pop',.5); f=round(t+d,3)
    return (f'  <div id="{id}" class="clip" data-start="{t}" data-duration="{round(d,3)}" data-track-index="5"><div id="{id}-in" class="burb" style="top:{top}px" data-layout-allow-overlap data-layout-allow-occlusion><u>WhatsApp · Abarrotes La Esquina</u>{s}</div></div>',
            f'tl.fromTo("#{id}-in",{{opacity:0,scale:.35,x:170,y:190,rotation:-3}},{{opacity:1,scale:1,x:0,y:0,rotation:0,duration:.5,ease:"back.out(1.5)"}},{t});\ntl.to("#{id}-in",{{opacity:0,scale:.6,x:150,y:160,duration:.26,ease:"power2.in"}},{f-.3:.3f});')
def zoom(sel,w,h,t,s,px,py,d=.6):
    lx,ly=w*(s-1)/2,h*(s-1)/2; x=max(-lx,min(lx,w*(.5-px)*s)); y=max(-ly,min(ly,h*(.5-py)*s))
    return f'tl.to("{sel}",{{scale:{s},x:{x:.1f},y:{y:.1f},duration:{d},ease:"power3.inOut"}},{t});\n'
def unir(ps): return '\n'.join(p[0] for p in ps),'\n'.join(p[1] for p in ps)
def aro(id,x,y,dur): return (f'  <div id="{id}-aro" class="aro" style="left:{x}px;top:{y}px"></div>\n', f'tl.fromTo("#{id}-aro",{{scale:.86}},{{scale:1.08,duration:{dur},ease:"none"}},0);\n')

# ---------- 1. El cuaderno (voz 1 en 0.35) ----------
filas=[('Juan','refresco y pan','85'),('Lupe','leche, huevo','120'),('Doña Rosa','¿cuánto era?','—'),('Pedro','¿ya pagó?','300'),('El de la esquina','…','50')]
a,j=aro('s1',1150,-380,8); h=a+'  <div id="s1-hoja" class="hoja">\n    <div class="margen"></div>\n    <p class="tit">Fiado</p>\n'; js=j
js+='tl.fromTo("#s1-hoja",{y:60,rotation:4.5},{y:0,rotation:2.2,duration:.7,ease:"power3.out"},0);\n'
for i,(x,b,c) in enumerate(filas):
    h+=f'    <div id="s1-f{i}" class="fila" style="top:{196+i*104}px"><span>{x}</span><em>{b}</em><strong>{c}</strong></div>\n'
    js+=f'tl.fromTo("#s1-f{i}",{{opacity:0,x:-30}},{{opacity:1,x:0,duration:.28,ease:"power2.out"}},{.45+i*.42:.2f});\n'
h+='    <div id="s1-mancha" class="mancha"></div>\n  </div>\n'
js+='''tl.to("#s1-hoja",{rotation:-5,x:70,y:30,duration:.5,ease:"back.out(1.6)"},3.95);
tl.fromTo("#s1-mancha",{opacity:0,scale:.4},{opacity:1,scale:1,duration:.3,ease:"power3.out"},5);
tl.to("#s1-f1",{opacity:.2,duration:.4},5.05);tl.to("#s1-f3",{opacity:.2,duration:.4},5.15);tl.to("#s1-f4",{opacity:.12,duration:.4},5.25);
tl.to("#s1-hoja",{rotation:2,x:0,y:10,duration:1.6,ease:"power2.inOut"},5.9);
'''
E1='left:120px;top:330px;width:900px;font-size:116px;line-height:.98'
a,b=unir([titulo('s1-t0',0,3.9,'En la tiendita,<br>el fiado vive en<br>un <b>cuaderno.</b>',E1),titulo('s1-t1',3.95,1.0,'Se <b>pierde.</b>',E1),titulo('s1-t2',4.97,.95,'Se <b>olvida.</b>',E1),titulo('s1-t3',5.95,2.05,'Y cobrar<br><b>da pena.</b>',E1)])
escena('s1-cuaderno',8,h+a,js+b,'''.hoja{position:absolute;left:1060px;top:130px;width:720px;height:820px;border-radius:10px;color:#22306b;font-family:'Caveat',cursive;background:repeating-linear-gradient(#fbf6e9 0 50px,#b9cfe0 50px 52px);box-shadow:0 40px 90px rgba(3,2,20,.6)}
.margen{position:absolute;left:84px;top:0;bottom:0;width:3px;background:#e0869a}
.tit{position:absolute;left:112px;top:44px;font-size:84px;font-weight:700;line-height:1}
.fila{position:absolute;left:112px;width:560px;display:flex;align-items:baseline;gap:18px;font-size:52px;line-height:1;font-weight:700}
.fila em{font-style:normal;font-weight:500;font-size:40px;opacity:.75;flex:1}
.mancha{position:absolute;left:400px;top:380px;width:250px;height:250px;border-radius:50%;border:16px solid rgba(139,88,40,.38);background:rgba(139,88,40,.1)}
''')

# ---------- pantallas completas ----------
def ancha(id,dur,clips,textos,zooms=()):
    a,j=aro(id,-560,420,dur)
    h=a+f'  <div id="{id}-p" class="panel" style="left:200px;top:56px;width:1520px;height:855px"><div id="{id}-z" class="z">\n'+'\n'.join(vid(f'{id}-v{i}',*c) for i,c in enumerate(clips))+'\n  </div></div>\n'
    j+=f'tl.fromTo("#{id}-p",{{y:90,scale:.92}},{{y:0,scale:1,duration:.6,ease:"power3.out"}},0);\n'+''.join(zoom(f'#{id}-z',1520,855,*z) for z in zooms)
    b,c=unir([texto(f'{id}-t{i}',t,d,s,'left:200px;top:940px;width:1520px') for i,(t,d,s) in enumerate(textos)])
    escena(id,dur,h+b,j+c)
ancha('s2-landing',3,[('landing',0,3)],[(.15,2.85,'<b>Cartoncitos</b> pasa ese cuaderno al celular.')],[(.9,1.35,.33,.3,1.6)])
ancha('s3-tablero',6,[('tablero',0,6)],[(.3,2.5,'El tendero ve <b>quién le debe</b> y cuánto,'),(2.85,3.15,'a quién le toca <b>pagar hoy</b> y quién va atrasado.')],[(.7,1.75,.36,.28,.8),(2.8,1.6,.72,.66,.8),(4.6,1,.5,.5,.8)])

# ---------- laptop + celular ----------
def doble(id,dur,lap,cel,ent,sale,textos,chips=(),burbs=(),zooms=(),extra=('','')):
    a,j=aro(id,1080,-300,dur)
    h=a+f'  <div id="{id}-lap" class="panel" style="left:64px;top:56px;width:1240px;height:840px"><div id="{id}-z" class="z">\n'+'\n'.join(vid(f'{id}-l{i}',*c) for i,c in enumerate(lap))
    h+=f'\n  </div></div>\n  <div id="{id}-cel" class="cel" style="left:1376px;top:48px;width:470px;height:984px">\n'+'\n'.join(vid(f'{id}-c{i}',*c,2) for i,c in enumerate(cel))+'\n  </div>\n'
    j+=f'tl.fromTo("#{id}-lap",{{x:276,y:70,scale:.94}},{{x:276,y:0,scale:1,duration:.5,ease:"power3.out"}},0);\ntl.to("#{id}-lap",{{x:0,duration:.5,ease:"power3.inOut"}},{ent-.25:.2f});\n'
    j+=f'tl.fromTo("#{id}-cel",{{y:1120,rotation:7}},{{y:0,rotation:0,duration:.65,ease:"back.out(1.25)"}},{ent});\n'; fx(ent,'whoosh-short',.28)
    if sale: j+=f'tl.to("#{id}-cel",{{y:1120,rotation:-5,duration:.42,ease:"power3.in"}},{sale});\ntl.to("#{id}-lap",{{x:276,duration:.5,ease:"power3.inOut"}},{sale+.2:.2f});\n'
    j+=''.join(zoom(f'#{id}-z',1240,840,*z) for z in zooms)
    ps=[texto(f'{id}-t{i}',t,d,s,'left:64px;top:922px;width:1270px;min-height:116px') for i,(t,d,s) in enumerate(textos)]
    ps+=[chip(f'{id}-k{i}',t,d,cl,s,1500 if cl=='wa' else 1470,20) for i,(t,d,cl,s) in enumerate(chips)]
    ps+=[burbuja(f'{id}-b{i}',*b) for i,b in enumerate(burbs)]
    b,c=unir(ps); escena(id,dur,h+b+extra[0],j+c+extra[1])
fx(4.05,'click',.5); fx(9.7,'click',.5)
doble('s4-alta',16,[('alta-form',0,4.3),('alta-codigo',4.3,6.1),('alta-listo',10.4,5.6)],[('cel-aviso',4.3,1.9),('cel-codigo',6.2,4.2),('cel-cartoncito',10.4,5.6)],4.3,None,
  [(.3,3.9,'Da de alta a su cliente en <b>unos segundos.</b>'),(4.4,5.9,'Le llega un código <b>por WhatsApp</b> y se lo dicta al tendero.'),(10.4,3.5,'Su número queda <b>confirmado</b>'),(13.9,2.1,'y tiene su cuenta <b>en un link.</b>')],
  [(4.9,11.1,'wa','WhatsApp')],
  [(5.3,4.6,'Hola Alejandro, bienvenido a Cartoncitos. Tu código es <strong>207158</strong>. Díctaselo a la tienda.',440),(11.9,4.0,'Listo Alejandro, tu número quedó confirmado. <strong>Este es tu cartoncito</strong>',470)],
  [(.8,1.3,.5,.3,1),(2.5,1.3,.5,.75,.8),(4,1,.5,.5,.3)])
fx(4.7,'click',.5); fx(10.1,'error',.28)
doble('s5-fiado',13,[('fiado',0,8),('limite',8,5)],[('cel-fiado',5.2,3.5)],5.2,8.1,
  [(.3,4.7,'Anota lo que se lleva, y <b>la app lleva la cuenta.</b>'),(5.3,2.7,'Al cliente le avisa <b>por WhatsApp.</b>'),(8.3,4.7,'Si se pasa de su límite, <b>la app no lo deja.</b>')],
  [(5.7,2.3,'wa','WhatsApp')],[(5.7,2.65,'Hola Alejandro, te anotamos <strong>$1.00</strong> (chicle). Ahora debes <strong>$1.00</strong>',470)],
  [(.5,1.22,.5,.5,.8),(4.5,1,.5,.5,.5),(9.5,1.6,.5,.74,.7)])

# dinero que baja + ondas del pago
ex_h='''  <svg id="s6-ondas" class="ondas" viewBox="0 0 1920 1080" data-layout-ignore><circle id="s6-o1" cx="684" cy="520" r="0"/><circle id="s6-o2" cx="684" cy="520" r="0"/></svg>
  <div id="s6-saldo" class="clip" data-start="13.2" data-duration="4.6" data-track-index="5"><div id="s6-saldo-in" class="saldo" data-layout-allow-overlap data-layout-allow-occlusion><p>Debe</p><div class="ven"><div id="s6-rod"><span>$1.00</span><span>$0.00</span></div></div></div></div>
'''
ex_j='''
tl.fromTo("#s6-o1",{attr:{r:0},opacity:.9},{attr:{r:900},opacity:0,duration:1.1,ease:"power2.out",immediateRender:false},12.55);
tl.fromTo("#s6-o2",{attr:{r:0},opacity:.9},{attr:{r:700},opacity:0,duration:1.1,ease:"power2.out",immediateRender:false},12.72);
tl.fromTo("#s6-saldo-in",{opacity:0,scale:.5,y:80},{opacity:1,scale:1,y:0,duration:.4,ease:"back.out(1.7)"},13.2);
tl.fromTo("#s6-rod",{y:0},{y:-150,duration:.6,ease:"back.inOut(1.4)"},13.95);
tl.to("#s6-saldo-in",{opacity:0,scale:.8,duration:.25,ease:"power2.in"},17.5);
'''
fx(2.0,'click',.5); fx(9.6,'click',.5); fx(12.5,'sparkle',.4); fx(13.2,'pop',.45)
doble('s6-cobro',19.5,[('cobro-enviar',0,3.8),('cobro-espera',3.8,8.7),('cobro-listo',12.5,7)],[('cel-solicitud',3.9,2.1),('cel-detalle',6,1.9),('cel-pagar',7.9,2.2),('cel-exito',10.1,4.8),('cel-recibo',14.9,4.6)],3.9,None,
  [(.3,3.4,'El tendero manda una <b>solicitud CoDi</b>'),(3.95,3.75,'y con la API de <b>Pey</b> le llega a la app de su banco.'),(7.8,4.1,'La aprueba. <b>Sin efectivo y sin comisión.</b>'),(12,3.1,'Pey confirma y <b>el saldo baja solo.</b>'),(15.2,4.3,'Y el recibo le llega <b>por WhatsApp.</b>')],
  [(4.4,10.4,'bk','App de su banco'),(14.95,4.55,'wa','WhatsApp')],
  [(15.5,3.9,'Hola Alejandro, recibimos tu abono de <strong>$1.00</strong> con CoDi. <strong>Quedaste al corriente</strong>, no debes nada.',420)],
  [(.5,1.25,.5,.55,.9),(3.3,1,.5,.5,.5)],(ex_h,ex_j))

# ---------- 7. QR (voz 15 en 0.3) ----------
a,j=aro('s7',370,-60,7)
h=a+'  <div id="s7-v" class="panel" style="left:420px;top:48px;width:592px;height:835px"><div id="s7-z" class="z">\n'+'\n'.join([vid('s7-l0','qr-ventana',0,3.9),vid('s7-l1','qr-listo',3.9,3.1)])
h+='\n  </div></div>\n  <div id="s7-cel" class="cel" style="left:1130px;top:48px;width:400px;height:838px">\n'+'\n'.join([vid('s7-c0','cel-escaneo',.7,2.2,2),vid('s7-c1','cel-qr-exito',2.9,4.1,2)])+'\n  </div>\n  <div id="s7-laser" class="laser" data-layout-ignore></div>\n'
j+='tl.fromTo("#s7-v",{y:90,scale:.92},{y:0,scale:1,duration:.5,ease:"power3.out"},0);\ntl.fromTo("#s7-cel",{x:700,rotation:10},{x:0,rotation:0,duration:.6,ease:"back.out(1.3)"},.6);\ntl.fromTo("#s7-laser",{opacity:0,y:0},{opacity:1,y:0,duration:.1},1.2);\ntl.to("#s7-laser",{y:262,duration:.55,ease:"sine.inOut"},1.3);tl.to("#s7-laser",{y:0,duration:.55,ease:"sine.inOut"},1.85);tl.to("#s7-laser",{opacity:0,duration:.15},2.45);\n'
fx(.6,'whoosh-short',.28); fx(3.9,'sparkle',.35)
b,c=unir([texto('s7-t0',.3,6.7,'En el mostrador también paga con el <b>QR de CoDi.</b>','left:160px;top:926px;width:1600px;justify-content:center')])
escena('s7-qr',7,h+b,j+c,f'.laser{{position:absolute;left:560px;top:388px;width:312px;height:7px;border-radius:9px;background:{TER};box-shadow:0 0 26px 6px rgba(208,123,71,.75)}}\n')

# ---------- 8. Link y Wallet (voz 16 en 0.3, 17 en 5.4) ----------
a,j=aro('s8',980,-50,11)
h=a+'  <div id="s8-cel" class="cel" style="left:1290px;top:48px;width:470px;height:984px">\n'+'\n'.join(vid(f's8-c{i}',f,t,d,2) for i,(f,t,d) in enumerate([('cel-link',0,2.7),('cel-cuenta',2.7,2.7),('cel-wallet',5.4,1.5),('cel-agregado',6.9,1.1),('cel-pase',8,3)]))+'\n  </div>\n'
j+='tl.fromTo("#s8-cel",{y:1120,rotation:7},{y:0,rotation:0,duration:.65,ease:"back.out(1.25)"},.1);\ntl.to("#s8-cel",{scale:1.04,rotation:-1.5,duration:.35,ease:"back.out(2)"},6.9);tl.to("#s8-cel",{scale:1,rotation:0,duration:.5,ease:"power2.out"},7.5);\n'
fx(.1,'whoosh-short',.28); fx(6.9,'pop',.5)
E8='left:130px;top:340px;width:1100px;font-size:120px;line-height:1'
b,c=unir([titulo('s8-t0',.3,2.4,'Abre su cuenta<br>desde el<br><b>WhatsApp.</b>',E8),titulo('s8-t1',2.75,2.6,'Sin instalar<br>nada y sin<br><b>contraseña.</b>',E8),titulo('s8-t2',5.4,1.65,'La guarda en<br>su <b>Google<br>Wallet</b>',E8),titulo('s8-t3',7.1,3.9,'y el saldo<br><b>se actualiza<br>solo.</b>',E8)])
escena('s8-wallet',11,h+b,j+c)

# ---------- 9. Cobro automático (voz 18 en 0.3, 19 en 3.7) ----------
fx(4.55,'click',.45)
ancha('s9-automatico',8,[('auto-ajustes',0,3.6),('auto-dia',3.6,4.4)],[(.3,3.2,'El día que le toca pagar, <b>Cartoncitos cobra solo:</b>'),(3.65,4.35,'un WhatsApp y el <b>cobro CoDi</b> en la app de su banco.')],[(.5,1.55,.3,.46,.9),(3.1,1,.5,.5,.5),(4.6,1.5,.82,.42,.8)])

# ---------- 10. Cierre (voz 20 en 0.5) ----------
random.seed(7); conf='';cj=''
for i in range(44):
    an=random.uniform(0,2*math.pi); r=random.uniform(420,1050); x,y=r*math.cos(an),r*math.sin(an)*.7; c=[TER,CLA,DUR,VER][i%4]
    conf+=f'<b id="s10-c{i}" style="background:{c};width:{random.choice([14,18,24])}px;height:{random.choice([10,14,24])}px"></b>'
    cj+=f'tl.fromTo("#s10-c{i}",{{x:0,y:0,opacity:0,rotation:0}},{{x:{x:.0f},y:{y:.0f},opacity:1,rotation:{random.randint(-300,300)},duration:.9,ease:"power3.out"}},.45);tl.to("#s10-c{i}",{{y:{y+random.uniform(260,520):.0f},opacity:0,duration:2.2,ease:"power1.in"}},1.35);\n'
h=f'''  <div id="s10-aro" class="aro" style="left:370px;top:-50px;opacity:.3"></div>
  <div class="conf" data-layout-ignore>{conf}</div>
  <div id="s10-logo" class="logo">{"".join(f'<span class="w">{l}</span>' for l in "cartoncitos")}<span class="w pt">.</span></div>
  <div id="s10-l" class="lema">{palabras("Fiado claro, <b>cobro con CoDi.</b>")}</div>
  <div id="s10-u" class="url">cartoncitos.vinery.dev</div>
  <div class="cred">Música: «Del Rio Bravo», Kevin MacLeod (incompetech.com), licencia CC BY 4.0</div>'''
fx(.45,'pop',.5)
escena('s10-cierre',7.5,h,'tl.fromTo("#s10-aro",{scale:.3},{scale:1,duration:1,ease:"power3.out"},0);\n'+cj+'''tl.fromTo("#s10-logo .w",{opacity:0,y:130,rotation:12},{opacity:1,y:0,rotation:0,duration:.5,ease:"back.out(1.7)",stagger:.035},.25);
tl.fromTo("#s10-l .w",{opacity:0,y:40},{opacity:1,y:0,duration:.35,ease:"power3.out",stagger:.09},1.45);
tl.fromTo("#s10-u",{opacity:0,scale:.6},{opacity:1,scale:1,duration:.45,ease:"back.out(2)"},3.2);
tl.to("#s10-u",{scale:1.05,duration:.5,ease:"sine.inOut",yoyo:true,repeat:5},3.9);
tl.to("#s10-aro",{scale:1.08,duration:6.3,ease:"none"},1.1);''','''.logo,.lema,.url{position:absolute;left:0;width:1920px;text-align:center}
.logo{top:330px;font-weight:900;font-size:216px;line-height:1;letter-spacing:-.045em}.pt{color:#d07b47}
.lema{top:588px;font-weight:700;font-size:66px}
.url{left:610px;width:700px;top:736px;height:92px;line-height:92px;border-radius:99px;background:#d07b47;color:#121037;font-weight:800;font-size:44px}
.cred{position:absolute;left:0;width:1920px;text-align:center;top:984px;font-size:28px;font-weight:500;color:#a9b9cf}
.conf b{position:absolute;left:950px;top:440px;border-radius:4px}
''')
TOTAL=ahora

# ---------- transiciones: el aro terracota cierra una escena y abre la otra ----------
CENTROS={'s2-landing':(1420,540),'s3-tablero':(960,480),'s4-alta':(1500,300),'s5-fiado':(1610,540),'s6-cobro':(960,520),'s7-qr':(1610,560),'s8-wallet':(716,460),'s9-automatico':(1525,540),'s10-cierre':(960,540)}
j=''
for id,t,_ in escenas[1:]:
    cx,cy=CENTROS[id]; R=math.ceil(max(math.hypot(cx-x,cy-y) for x in(0,1920) for y in(0,1080)))+20
    o=',immediateRender:false'
    j+=f'tl.set(["#a1","#a2","#hc","#an"],{{attr:{{cx:{cx},cy:{cy}}}}},{t-.4:.3f});\n'
    j+=f'tl.fromTo("#a1",{{attr:{{r:0}}}},{{attr:{{r:{R}}},duration:.36,ease:"power2.in"{o}}},{t-.38:.3f});\ntl.fromTo("#a2",{{attr:{{r:0}}}},{{attr:{{r:{R}}},duration:.28,ease:"power2.in"{o}}},{t-.28:.3f});\n'
    j+=f'tl.set(["#a1","#a2"],{{attr:{{r:0}}}},{t+.001:.3f});tl.set(["#tapa","#an"],{{opacity:1}},{t+.001:.3f});\n'
    j+=f'tl.fromTo("#hc",{{attr:{{r:0}}}},{{attr:{{r:{R}}},duration:.5,ease:"power2.out"{o}}},{t+.001:.3f});\ntl.fromTo("#an",{{attr:{{r:0}}}},{{attr:{{r:{R+30}}},duration:.5,ease:"power2.out"{o}}},{t+.001:.3f});\ntl.set(["#tapa","#an"],{{opacity:0}},{t+.505:.3f});\n'
    efectos.append((t-.3,['whoosh','whoosh-short'][len(efectos)%2],.3))
open('compositions/aros.html','w').write(f'''<template>
<style>#root{{position:absolute;inset:0}}#svg-aros{{position:absolute;inset:0;width:1920px;height:1080px}}</style>
<div id="root" data-composition-id="aros" data-width="1920" data-height="1080">
<svg id="svg-aros" viewBox="0 0 1920 1080" data-layout-ignore>
<defs><mask id="hoyo" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080"><rect width="1920" height="1080" fill="#fff"/><circle id="hc" r="0" fill="#000"/></mask></defs>
<circle id="a1" r="0" fill="{TER}"/><circle id="a2" r="0" fill="{IND}"/>
<rect id="tapa" width="1920" height="1080" fill="{IND}" mask="url(#hoyo)" opacity="0"/><circle id="an" r="0" fill="none" stroke="{TER}" stroke-width="44" opacity="0"/>
</svg></div>
<script>
const tl = gsap.timeline({{ paused: true }});
{j}
window.__timelines["aros"] = tl;
</script>
</template>
''')

# ---------- voz, música y efectos ----------
VOZ=[('s1-cuaderno',.35,0,7.0),('s2-landing',.1,7.22,9.7),('s3-tablero',.3,9.9,15.05),('s4-alta',.3,15.4,17.9),('s4-alta',4.4,18.0,21.6),('s4-alta',10.2,21.85,27.15),
('s5-fiado',.3,27.3,31.6),('s5-fiado',5.3,31.85,33.5),('s5-fiado',8.3,33.52,36.8),('s6-cobro',.3,36.95,39.9),('s6-cobro',3.95,40.2,43.7),('s6-cobro',7.8,43.94,48.05),('s6-cobro',12.0,48.27,51.2),('s6-cobro',15.2,51.22,53.1),
('s7-qr',.3,53.35,56.6),('s8-wallet',.3,56.92,61.75),('s8-wallet',5.4,62.0,65.25),('s9-automatico',.3,65.48,68.65),('s9-automatico',3.7,68.8,72.35),('s10-cierre',.5,72.62,75.96)]
ini={i:t for i,t,_ in escenas}; voces=[(round(ini[e]+o,3),a,b) for e,o,a,b in VOZ]
for (t,a,b),(u,_,_) in zip(voces,voces[1:]): assert t+b-a<=u+.02,(t,a,b,u)
import os
if '--audio' in sys.argv:
    ff=lambda *a: subprocess.run(['ffmpeg','-v','error','-y',*map(str,a)],check=True)
    ff('-i','../clips/voz/original.wav','-af','highpass=f=75,afftdn=nr=8:nf=-50,acompressor=threshold=-22dB:ratio=2.6:attack=8:release=140:makeup=3,loudnorm=I=-16:TP=-1.5:LRA=7','-ar','48000','assets/audio/.voz.wav')
    for n,(t,a,b) in enumerate(voces): ff('-ss',a,'-t',round(b-a,3),'-i','assets/audio/.voz.wav','-af',f'afade=t=in:d=0.02,afade=t=out:st={b-a-.05:.3f}:d=0.05','-ar','48000',f'assets/audio/voz-{n+1:02}.wav')
    # música: empieza en un compás (120 ppm = 2 s) y su final natural cae en el cierre; baja sola cuando hay voz
    OFF=2*round((194-(TOTAL-2.2))/2); ent=[]
    for n in range(len(voces)): ent+=['-i',f'assets/audio/voz-{n+1:02}.wav']
    f=''.join(f'[{n+1}]adelay={int(t*1000)}:all=1[d{n}];' for n,(t,_,_) in enumerate(voces))+''.join(f'[d{n}]' for n in range(len(voces)))+f'amix=inputs={len(voces)}:normalize=0,apad=whole_dur={TOTAL},aformat=channel_layouts=stereo[llave];'
    f+=f'[0]atrim={OFF}:{OFF+TOTAL},asetpts=PTS-STARTPTS,volume=-5dB,highpass=f=60[m];[m][llave]sidechaincompress=threshold=0.02:ratio=3.4:attack=60:release=420:makeup=1,afade=t=in:d=0.25,afade=t=out:st={TOTAL-1.2}:d=1.2[o]'
    ff('-i','assets/audio/del-rio-bravo.mp3',*ent,'-filter_complex',f,'-map','[o]','-ar','48000','assets/audio/musica.wav')
    os.remove('assets/audio/.voz.wav'); print('música desde el segundo',OFF)
au=f'      <audio id="musica" src="assets/audio/musica.wav" data-start="0" data-duration="{TOTAL:g}" data-track-index="10" data-volume="0.62"></audio>\n'
for n,(t,a,b) in enumerate(voces): au+=f'      <audio id="voz-{n+1:02}" src="assets/audio/voz-{n+1:02}.wav" data-start="{t:g}" data-duration="{b-a:.3f}" data-track-index="11" data-volume="1"></audio>\n'
DUR_FX={'pop':.4,'click':.37,'error':.9,'sparkle':1.6,'whoosh':.55,'whoosh-short':.55}; pista=[-1,-1,-1]
for n,(t,f,v) in enumerate(sorted(efectos)):
    d=DUR_FX[f]; k=next(i for i,x in enumerate(pista) if x<=t); pista[k]=t+d
    au+=f'      <audio id="fx-{n:02}" src="assets/audio/{f}.mp3" data-start="{t:.3f}" data-duration="{d}" data-track-index="{12+k}" data-volume="{v}" data-fade-out="0.1"></audio>\n'
hosts=''
for id,t,d in escenas: hosts+=f'      <div id="{id}" data-composition-id="{id}" data-composition-src="compositions/{id}.html" data-start="{t:g}" data-duration="{d:g}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>\n'; print(f'{t:6.1f}  {id}')
hosts+=f'      <div id="aros" data-composition-id="aros" data-composition-src="compositions/aros.html" data-start="0" data-duration="{TOTAL:g}" data-track-index="2" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:50"></div>\n'
print('total',TOTAL)
open('index.html','w').write(f'''<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Cartoncitos: video del hackatón</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>*{{margin:0;padding:0;box-sizing:border-box}}html,body{{width:1920px;height:1080px;overflow:hidden;background:{IND}}}#root{{position:relative;width:1920px;height:1080px}}#fondo{{position:absolute;inset:0;background:{IND}}}</style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL:g}" data-width="1920" data-height="1080">
      <div id="fondo"></div>
{hosts}{au}    </div>
    <script>window.__timelines = window.__timelines || {{}}; window.__timelines["main"] = gsap.timeline({{ paused: true }});</script>
  </body>
</html>
''')
