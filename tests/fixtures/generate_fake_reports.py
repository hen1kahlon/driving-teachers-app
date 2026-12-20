import random
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import Color, red, black, white
pdfmetrics.registerFont(TTFont("DV","/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DVB","/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("LS","/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"))
pdfmetrics.registerFont(TTFont("LSB","/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"))
random.seed(7)
FIRST=["דנה","יובל","מיכל","אורן","נועה","תומר","שירה","עידו","רונית","אסף","הדס","גיא","ליאור","מאיה","רועי","טליה","בן","נדב","אלון","שני"]
LAST=["מומצא","בדוי","לדוגמה","פיקטיבי","דמיוני","נסיוני","מדומה","שרוטי","תיאורטי","זמני"]
def name(i): return f"{FIRST[i%len(FIRST)]} {LAST[(i*3+i//7)%len(LAST)]}"
def fid(i): return f"9900{i:05d}"
import re as _re
def _heb(t): return bool(_re.search(r"[\u0590-\u05ff]",t))
def vis(s):
    out=[]
    for tok in s.split(" ")[::-1]:
        if _heb(tok): tok=tok[::-1].translate(str.maketrans("()","()"[::-1]))
        out.append(tok)
    return " ".join(out)
def he(c,s,x,y,font,size,align="r"):
    c.setFont(font,size); t=vis(s); w=pdfmetrics.stringWidth(t,font,size)
    c.drawString(x-w if align=="r" else (x-w/2 if align=="c" else x),y,t)
def lt(c,s,x,y,font,size,align="l"):
    c.setFont(font,size); w=pdfmetrics.stringWidth(s,font,size)
    c.drawString(x-w if align=="r" else (x-w/2 if align=="c" else x),y,s)
def money(v): return f"{v:,.2f}"
def money1(v): return f"{v:,.1f}"
H=842
# ---------------- adimobile (A4 portrait) ----------------
def adi(path):
    amounts=[380,380,380,1500,2500,380,220,1140,3000,380,300,380,230,500,440,380,380,3000,380,380]
    rows=[]
    n=362
    day=1
    stu=[(name(i),fid(i)) for i in range(18)]
    for k in range(52):
        if k%6==5: day+=1
        d=min(day,20)
        s=stu[(k*5)%len(stu)] if k%9 else stu[(k-1)*5%len(stu)]   # some repeats back to back
        a=amounts[(k*7)%len(amounts)]
        if k==22: a=-380                                       # credit
        kind="חש' זיכוי" if a<0 else "חש' קבלה"
        desc=("hendriver_12:" if k%3==0 else "22110:")
        before=round(a/1.18,2); vat=round(a-before,2)
        rows.append(dict(n=n+k,i=k+1,date=f"{d:02d}/12/2026",kind=kind,cust=s[0],id=s[1],desc=desc,b=before,v=vat,a=a))
    # duplicate pair (same student, same amount, adjacent) to exercise soft warning
    rows[31].update(cust=rows[30]["cust"],id=rows[30]["id"],a=rows[30]["a"],b=rows[30]["b"],v=rows[30]["v"],date=rows[30]["date"])
    T_a=sum(r["a"] for r in rows); T_v=sum(r["v"] for r in rows); T_b=sum(r["b"] for r in rows)
    c=canvas.Canvas(path,pagesize=(595,842)); c.setTitle("דוח הכנסות - נתוני דוגמה")
    pages=[rows[:25],rows[25:49],rows[49:]]
    for pi,pg in enumerate(pages):
        y0=842
        if pi==0:
            lt(c,"208854331",0,0,"DV",1)  # placeholder to keep nothing
            c.setFillColor(black)
            lt(c,"000000000 :פ.ח",283+2,842-25-9,"DV",10,"l") if False else None
            he(c,"מורה לדוגמה | | | ח.פ: 000000000",373+25,842-34,"DV",10,"r")
            he(c,"דוח הכנסות",580,842-56,"DVB",18,"r")
            lt(c,"01/12/2026",245,842-64,"DV",11); he(c,"עד",224,842-64,"DV",11,"r"); lt(c,"20/12/2026",109,842-64,"DV",11)
            he(c,"דוח זה מכיל הכנסות מחשבוניות, חש' קבלה וחשבוניות ידניות והוא כולל זיכויים.",455,842-84,"DV",8,"r")
        ty=842-104
        c.setFillColor(Color(.85,.85,.85)); c.rect(24,ty-5,572,18,fill=1,stroke=0); c.setFillColor(black)
        c.line(24,ty+13,596,ty+13); c.line(24,ty-5,596,ty-5)
        he(c,"אחרי מע\"מ",84,ty,"DVB",8.5,"r"); he(c,"מע\"מ",132,ty,"DVB",8.5,"r"); he(c,"לפני מע\"מ",194,ty,"DVB",8.5,"r")
        he(c,"תיאור",244,ty,"DVB",8.5,"r"); he(c,"ת.ז/ח.פ",309,ty,"DVB",8.5,"r"); he(c,"לקוח",362,ty,"DVB",8.5,"r")
        he(c,"סוג",418,ty,"DVB",8.5,"r"); he(c,"תאריך",485,ty,"DVB",8.5,"r"); he(c,"אסמכתא",537,ty,"DVB",6.5,"r"); lt(c,"#",569,ty,"DVB",8.5,"r")
        y=ty-26
        for r in pg:
            lt(c,money(r["a"]),84,y,"DV",9,"r"); lt(c,money(r["v"]),132,y,"DV",9,"r"); lt(c,money(r["b"]),194,y,"DV",9,"r")
            if r["desc"].startswith("hendriver"):
                lt(c,"hendriver_1",244,y+1,"DV",6.5,"r"); lt(c,"2:",244,y-6,"DV",6.5,"r")
            else: lt(c,"22110:",244,y-6,"DV",6.5,"r")
            lt(c,r["id"],249,y,"DV",8.5); he(c,r["cust"],362,y,"DV",8.5,"r")
            he(c,r["kind"],418,y,"DV",9,"r"); lt(c,r["date"],428,y,"DV",9)
            lt(c,str(r["n"]),537,y,"DV",9,"r"); lt(c,str(r["i"]),569,y,"DV",9,"r")
            y-=27
        if pi==2:
            c.line(24,y+14,596,y+14)
            c.setFillColor(red); he(c,"סה\"כ",569,y,"DV",9,"r")
            lt(c,money1(T_a),70,y,"DV",9,"r"); lt(c,money1(T_v),132,y,"DV",9,"r"); lt(c,money1(T_b),194,y,"DV",9,"r"); c.setFillColor(black)
            he(c,"*** סוף הפלט ***",300,y-24,"DV",12,"c")
        c.setFillColor(Color(.55,.55,.55)); he(c,"יום ראשון 20 דצמבר 2026",569,842-815-10,"DV",8,"r")
        he(c,"עמוד",410,842-815-10,"DV",8,"r"); lt(c,f"{pi+1}",290,842-815-10,"DV",8); he(c,"מתוך 3",350,842-815-10,"DV",8,"r")
        he(c,"מסמך ממוחשב",250,842-815-10,"DV",8,"r"); he(c,"הופק ע\"י עדי מובייל",150,842-815-10,"DV",8,"r"); c.setFillColor(black)
        c.showPage()
    c.save(); return rows,(T_a,T_v,T_b)
# ---------------- alpha drive (A4 landscape) ----------------
def alfa(path):
    W,Hh=842,595
    amounts=[360,360,229,229,360,360,1440,360,360,160,360,360,360,360,360,360,180,180,229,229,360,340,500,340,360]
    rows=[]; doc=110110773; day=1
    stu=[(name(i+30),fid(i+30)) for i in range(16)]
    for k in range(83):
        if k%3==2: day+=1
        d=min(day,31); a=amounts[(k*11)%len(amounts)]
        doc+=random.choice([1,1,1,2,3]) 
        if k in (14,15,16): doc+=0
        what="6× לימוד נהיגה" if k%17==9 else "לימוד נהיגה"
        if what.startswith("6"): a=a*6 if a<=360 else a
        pay="מזומן" if k%6 else "העברה"
        s=stu[(k*3)%len(stu)]
        rows.append(dict(date=f"{d:02d}/12/2024",time=f"{8+(k*37)%11:02d}:{(k*20)%60:02d}",what=what,payer=s[0],id=s[1],pay=pay,doc=doc,amt=a))
    # a couple of out-of-order document numbers, like the real export
    rows[20]["doc"],rows[21]["doc"]=rows[21]["doc"],rows[20]["doc"]
    # one pair with the same payer/date/amount
    rows[40].update(date=rows[39]["date"],payer=rows[39]["payer"],id=rows[39]["id"],amt=rows[39]["amt"])
    T=sum(r["amt"] for r in rows)
    c=canvas.Canvas(path,pagesize=(W,Hh)); c.setTitle("דוח הכנסות - נתוני דוגמה")
    cols=[("שולם",33,100),("חשבונית מס",100,170),("רכב",170,233),("מורה",233,302),("מס' מסמך",302,376),("מסמך",376,481),
          ("א.תשלום",481,530),("ת\"ז",530,592),("המשלם",592,658),("בעבור",658,738),("שעה",738,770),("תאריך",770,833)]
    px=lambda v:v*0.9
    pages=[rows[:25],rows[25:50],rows[50:75],rows[75:]]
    for pi,pg in enumerate(pages):
        he(c,"מורה לדוגמה",px(462)+0,Hh-45,"LSB",14,"c")
        he(c,"ע.מ/ח.פ: 000000000  טל: 0500000000",px(515),Hh-69,"LS",8,"r")
        top=Hh-px(88)
        c.setLineWidth(.5); c.rect(px(32),top-px(18),px(801),px(18))
        he(c,"דוח הכנסות 01/12/2024 - 31/12/2024 (ללא חשבוניות עסקה)",px(582),top-px(13),"LSB",8,"c")
        hy=top-px(18)-px(20)
        c.setFillColor(Color(.93,.96,1)); c.rect(px(32),hy,px(801),px(20),fill=1,stroke=1); c.setFillColor(black)
        for t,a,b in cols: he(c,t,px((a+b)/2),hy+5,"LSB",7.5,"c")
        y=hy
        rh=px(19.3)
        for r in pg:
            y-=rh; c.setLineWidth(.3); c.rect(px(32),y,px(801),rh)
            for t,a,b in cols[1:]: c.line(px(a),y,px(a),y+rh)
            ty=y+5
            lt(c,money(r["amt"]),px(98),ty,"LS",8,"r"); lt(c,money(r["amt"]),px(168),ty,"LS",8,"r")
            lt(c,"1234567",px(168+ (232-168)/2+0),ty,"LS",8,"c") if False else lt(c,"1234567",px(202),ty,"LS",8,"c")
            he(c,"מורה לדוגמה",px(268),ty,"LS",8,"c"); lt(c,str(r["doc"]),px(373),ty,"LS",8,"r")
            he(c,"חשבונית מס קבלה",px(428),ty,"LS",8,"c"); he(c,r["pay"],px(505),ty,"LS",8,"c")
            lt(c,r["id"],px(590),ty,"LS",8,"r"); he(c,r["payer"],px(625),ty,"LS",8,"c")
            he(c,r["what"],px(698),ty,"LS",8,"c"); lt(c,r["time"],px(767),ty,"LS",8,"r"); lt(c,r["date"],px(830),ty,"LS",8,"r")
        if pi==3:
            y-=rh; c.rect(px(32),y,px(801),rh)
            he(c,"סה\"כ:",px(172),y+5,"LS",8,"r"); lt(c,money(T),px(98),y+5,"LS",8,"r"); lt(c,money(T),px(168),y+5,"LS",8,"r")
        c.showPage()
    c.save(); return rows,T
if __name__=="__main__":
    ra,ta=adi("/tmp/fake/adimobile-income-sample-FAKE.pdf"); print("adi",len(ra),ta)
    rb,tb=alfa("/tmp/fake/alphadrive-income-sample-FAKE.pdf"); print("alfa",len(rb),tb, "cash",sum(r['amt'] for r in rb if r['pay']=='מזומן'),"transfer",sum(r['amt'] for r in rb if r['pay']!='מזומן'))
