# Sequoia · modelo de valoración fundamental (se ejecuta a mano cuando cambian los fundamentales)
# Flujo para el accionista = beneficio × (1 − g/ROE). 5 años al crecimiento g, 5 años convergiendo a gt, valor terminal.
# Si roe es None, la base ya es caja distribuible (conversión 100%).
# Modelo "ingresos" (empresas en hipercrecimiento sin beneficio estable): ingresos × margen neto a largo plazo.
import json
def val(e0, roe, g1, r, gt, n1=5, n2=5):
    pv = 0; e = e0
    for t in range(1, n1 + n2 + 1):
        g = g1 if t <= n1 else g1 + (gt - g1) * (t - n1) / n2
        e *= 1 + g
        conv = 1 if roe is None else max(0, 1 - g / roe)
        pv += e * conv / (1 + r) ** t
    convt = 1 if roe is None else 1 - gt / roe
    return pv + e * (1 + gt) * convt / (r - gt) / (1 + r) ** (n1 + n2)
def val_ing(rev0, g1, m_lp, r, gt, n=10):
    # ingresos crecen g1 decayendo linealmente hasta gt en n años; margen sube linealmente hasta m_lp; reinversión 30% durante el crecimiento
    pv = 0; rev = rev0
    for t in range(1, n + 1):
        g = g1 + (gt - g1) * (t - 1) / (n - 1)
        rev *= 1 + g
        m = m_lp * t / n
        pv += rev * m * 0.7 / (1 + r) ** t
    return pv + rev * m_lp * (1 + gt) * 0.85 / (r - gt) / (1 + r) ** n

# mc y p: capitalización (millones) y precio de la misma fecha → nº de acciones
ES = [
 # t, yahoo, nombre, sector, mc, p, E, roe, g, r, gt, m, base, riesgo, confianza
 ("ITX","ITX.MC","Inditex","Textil",185939.46,59.66,6692,0.50,0.07,0.08,0.025,0.20,"Beneficio neto 2026e 6.692 M€ (9M: 4.982 M€, +7,8%)","Bajo: caja neta 11.517 M€","alta"),
 ("SAN","SAN.MC","Santander","Banca",154939.20,10.644,15000,0.165,0.06,0.105,0.03,0.25,"Beneficio ordinario 2026e ~15.000 M€ (9M: 11.176 M€, +16%)","Medio: Brasil y ciclo de crédito","media"),
 ("IBE","IBE.MC","Iberdrola","Eléctrica",158954.23,23.82,7000,0.11,0.06,0.075,0.025,0.20,"Beneficio neto ajustado 2026e ~7.000 M€ (9M ajust.: 5.140 M€)","Medio-bajo: regulada, deuda 54.561 M€","media"),
 ("BBVA","BBVA.MC","BBVA","Banca",120081.75,21.79,12100,0.20,0.07,0.115,0.03,0.25,"Beneficio 2026e ~12.100 M€ (9M: >9.000 M€; ROTE 22%)","Medio-alto: México y Turquía","media"),
 ("CABK","CABK.MC","CaixaBank","Banca",78548.97,11.26,6700,0.18,0.04,0.095,0.025,0.25,"Beneficio 2026e ~6.700 M€ (9M: 4.962 M€, +12,9%)","Medio: sensible a tipos en España","media"),
 ("AENA","AENA.MC","Aena","Aeropuertos",42960.00,28.64,2250,0.25,0.05,0.075,0.02,0.20,"Beneficio 2026e ~2.250 M€ (9M: 1.774,7 M€, +12,4%)","Bajo-medio: tarifas reguladas (DORA III)","alta"),
 ("FER","FER.MC","Ferrovial","Infraestructuras",41365.79,56.70,900,None,0.10,0.08,0.03,0.25,"Caja de proyectos ~900 M€/año (dividendos de autopistas)","Medio: depende de autopistas de EE. UU.; modelo poco fiable","baja"),
 ("REP","REP.MC","Repsol","Energía",30848.07,28.77,3000,0.10,0.01,0.095,0.01,0.35,"Beneficio normalizado ~3.000 M€ (2026 excepcional: 9M ajust. 5.419 M€)","Alto: cíclica, crudo y refino","media"),
 ("AMS","AMS.MC","Amadeus","Tecnología",27283.94,63.22,1450,0.27,0.07,0.085,0.025,0.20,"Beneficio 2026e ~1.450 M€ (FCF guía 1.350–1.450 M€)","Bajo-medio: líder en reservas de viaje","alta"),
 ("TEF","TEF.MC","Telefónica","Telecom.",19289.89,3.402,2600,None,0.03,0.095,0.01,0.35,"FCF normalizado ~2.600 M€ (guía 2026 ~3.100 M€)","Alto: deuda neta 25.186 M€","media"),
 ("ACS","ACS.MC","ACS","Construcción",24661.71,89.50,1155,0.25,0.08,0.09,0.025,0.25,"Beneficio ordinario 2026e hasta 1.155 M€ (9M: 789 M€, +35%)","Medio: contratos y centros de datos en EE. UU.","media"),
 ("ACX","ACX.MC","Acerinox","Siderurgia",4213.77,16.94,232,0.08,0.03,0.10,0.015,0.35,"Beneficio 2026e ~232 M€ (9M: 162 M€)","Alto: cíclica, aranceles","media"),
 ("ANA","ANA.MC","Acciona","Infraestructuras",11530.87,210.20,550,0.10,0.05,0.09,0.02,0.30,"Beneficio normalizado ~550 M€ (sin plusvalías; 2025: 803 M€)","Alto: rotación de activos y deuda","baja"),
 ("ANE","ANE.MC","Acciona Energía","Renovables",7053.83,21.76,300,0.08,0.04,0.085,0.02,0.30,"Beneficio normalizado ~300 M€ (sin ventas de activos)","Alto: precios eléctricos","baja"),
 ("BKT","BKT.MC","Bankinter","Banca",13424.57,14.95,1200,0.19,0.04,0.095,0.025,0.25,"Beneficio 2026e ~1.200 M€ (9M: 901 M€, +11%)","Medio: tipos de interés","alta"),
 ("CLNX","CLNX.MC","Cellnex","Telecom. infra",16954.63,25.47,1300,None,0.04,0.085,0.02,0.30,"Caja recurrente para el accionista ~1.300 M€ (RLFCF 9M: 1.390 M€)","Alto: deuda elevada","media"),
 ("COL","COL.MC","Colonial","Inmobiliaria",3048.29,4.954,215,None,0.02,0.08,0.015,0.30,"Beneficio recurrente 2026e ~215 M€ (9M: 162 M€)","Medio: oficinas, tipos","media"),
 ("ELE","ELE.MC","Endesa","Eléctrica",43930.37,42.18,2400,0.30,0.03,0.08,0.02,0.20,"Beneficio ordinario 2026e >2.400 M€ (9M: 2.125 M€)","Medio-bajo: regulación","alta"),
 ("ENG","ENG.MC","Enagás","Gas regulado",4417.15,16.88,235,0.08,0.0,0.08,0.01,0.25,"Beneficio recurrente 2026e ~235 M€","Medio: marco regulatorio","media"),
 ("FDR","FDR.MC","Fluidra","Piscinas",3350.73,17.43,290,0.12,0.06,0.09,0.025,0.25,"Beneficio ajustado 2026e ~290 M€ (9M: 221 M€)","Medio: construcción de piscinas","media"),
 ("GRF","GRF.MC","Grifols","Farmacia",4228.06,9.932,520,0.08,0.08,0.10,0.025,0.35,"Beneficio 2026e ~520 M€ (9M: 390 M€, +28%)","Alto: deuda neta ~9.000 M€","media"),
 ("IAG","IAG.MC","IAG","Aerolíneas",22219.02,4.825,2600,0.30,0.03,0.11,0.02,0.35,"Beneficio normalizado ~2.600 M€","Alto: cíclica, combustible","media"),
 ("IDR","IDR.MC","Indra","Defensa/Tecnología",10832.45,61.14,480,0.18,0.12,0.09,0.025,0.25,"Beneficio 2026e ~480 M€ (9M: 355 M€, +22%)","Medio: gasto en defensa","media"),
 ("LOG","LOG.MC","Logista","Distribución",4893.17,36.80,282,0.40,0.02,0.08,0.015,0.20,"Beneficio ejercicio 2026: 282 M€","Bajo-medio: tabaco en declive","alta"),
 ("MAP","MAP.MC","Mapfre","Seguros",13266.72,4.304,1200,0.14,0.04,0.095,0.02,0.25,"Beneficio 2026e ~1.200 M€ (9M: 924 M€, +11,5%)","Medio: siniestralidad, Latam","alta"),
 ("MRL","MRL.MC","Merlin","Inmobiliaria",7111.40,11.47,360,None,0.04,0.08,0.02,0.30,"FFO 2026e 0,58 €/acción (~360 M€)","Medio: centros de datos","media"),
 ("MTS","MTS.MC","ArcelorMittal","Siderurgia",43911.50,56.94,2800,0.06,0.02,0.105,0.015,0.35,"Beneficio normalizado ~2.800 M€ (3T ajust.: 0,9 bn$)","Alto: cíclica","baja"),
 ("NTGY","NTGY.MC","Naturgy","Gas y electricidad",29476.26,30.44,2200,0.18,0.02,0.08,0.015,0.20,"Beneficio 2026e ~2.200 M€ (9M: 1.758 M€)","Medio: precios energía","alta"),
 ("PUIG","PUIG.MC","Puig","Cosmética",3361.78,19.24,560,0.15,0.06,0.09,0.025,0.25,"Beneficio ajustado 2026e ~560 M€ (1S: 260 M€)","Medio: consumo de lujo","media"),
 ("RED","RED.MC","Redeia","Red eléctrica",7872.71,14.56,560,0.10,0.04,0.075,0.02,0.20,"Beneficio 2026e ~560 M€ (9M: 410 M€, +5,3%)","Bajo: regulada","alta"),
 ("ROVI","ROVI.MC","Rovi","Farmacia",2940.93,57.30,160,0.18,0.06,0.09,0.025,0.25,"Beneficio normalizado ~160 M€ (9M: 162,8 M€ con extraordinario)","Medio: fabricación a terceros","media"),
 ("SAB","SAB.MC","Sabadell","Banca",16885.13,3.530,1550,0.14,0.04,0.10,0.025,0.25,"Beneficio recurrente ~1.550 M€ (3T: 405 M€)","Medio: tras venta de TSB","media"),
 ("SCYR","SCYR.MC","Sacyr","Concesiones",3219.90,3.988,160,0.08,0.08,0.09,0.025,0.30,"Beneficio 2026e ~160 M€ (9M: 116 M€, +87%)","Alto: deuda de proyectos; el modelo infravalora concesiones","baja"),
 ("SLR","SLR.MC","Solaria","Renovables",2055.89,15.46,180,0.15,0.10,0.095,0.02,0.35,"Beneficio normalizado ~180 M€ (9M: 178 M€ con ingresos no recurrentes)","Alto: deuda y precios eléctricos","media"),
 ("UNI","UNI.MC","Unicaja","Banca",8192.59,3.184,720,0.12,0.03,0.10,0.02,0.25,"Beneficio 2026e ~720 M€ (9M: 543 M€, +8,1%)","Medio: tipos en España","alta"),
]
US = [
 # t, yahoo, nombre, sector, acciones (miles de millones), E (miles de millones $), roe, g, r, gt, m, base, riesgo, conf, modelo
 ("AAPL","AAPL","Apple","Tecnología",14.9,132.2,1.6,0.08,0.085,0.03,0.20,"Beneficio ejercicio 2026: 132.200 M$","Medio: dependencia del iPhone","alta","e"),
 ("MSFT","MSFT","Microsoft","Software/Nube",7.43,145,0.30,0.13,0.085,0.03,0.20,"Beneficio 2027e ~145.000 M$ (1T: 36.600 M$)","Medio: gasto en IA","alta","e"),
 ("NVDA","NVDA","Nvidia","Semiconductores",24.2,245,0.80,0.15,0.10,0.03,0.30,"Beneficio ejercicio 2027e ~245.000 M$ (3T: 65.300 M$)","Alto: ciclo de inversión en IA","media","e"),
 ("GOOGL","GOOGL","Alphabet (Google)","Internet/Nube",12.1,140,0.30,0.12,0.085,0.03,0.20,"Beneficio normalizado ~140.000 M$ (sin plusvalías de participadas)","Medio: competencia en búsqueda por IA","media","e"),
 ("AMZN","AMZN","Amazon","Comercio/Nube",10.8,85,0.20,0.15,0.09,0.03,0.25,"Beneficio 2026e ~85.000 M$ (FCF negativo por inversión en IA)","Medio-alto: gasto en IA","media","e"),
 ("SPCX","SPCX","SpaceX","Espacio/IA",13.58,58,None,0.35,0.11,0.03,0.30,"Ingresos anualizados ~58.000 M$ (3T: 14.580 M$); margen neto a largo plazo 20%","Muy alto: inversión masiva en IA y Starship","baja","r:0.20"),
 ("META","META","Meta","Internet",2.52,75,0.30,0.12,0.09,0.03,0.25,"Beneficio normalizado ~75.000 M$ (sin cargo legal)","Medio-alto: regulación, gasto en IA","media","e"),
 ("TSLA","TSLA","Tesla","Automóvil/IA",3.3,7,0.08,0.15,0.10,0.03,0.35,"Beneficio no GAAP ~7.000 M$ (3T: 1.700 M$)","Muy alto: el precio descuenta robotaxis y robots","baja","e"),
 ("AVGO","AVGO","Broadcom","Semiconductores",4.9,50,0.50,0.20,0.095,0.03,0.30,"Beneficio ejercicio 2026e ~50.000 M$ (3T no GAAP: 16.400 M$)","Alto: clientes de IA concentrados","media","e"),
 ("LLY","LLY","Eli Lilly","Farmacia",0.897,38,0.60,0.15,0.085,0.03,0.25,"Beneficio subyacente 2026e ~38.000 M$ (BPA guía 35–36 $ tras cargos)","Medio: precios de fármacos, competencia","media","e"),
 ("BRKB","BRK-B","Berkshire Hathaway","Conglomerado",2.15,50,0.10,0.05,0.08,0.03,0.20,"Beneficio operativo ~50.000 M$ (9M: 37.000 M$) + 200.000 M$ de caja excedente (de 377.000 M$)","Bajo","alta","e"),
 ("ANT","ANT","Anthropic","IA",13.22,75,None,0.45,0.12,0.03,0.40,"Ingresos anualizados estimados ~75.000 M$ (1S: 16.300 M$; 2T: 11.600 M$); margen neto a largo plazo 25%","Muy alto: pérdidas, coste de cómputo. Ojo: Claude es de Anthropic","baja","r:0.25"),
 ("WMT","WMT","Walmart","Distribución",7.97,22.9,0.22,0.08,0.075,0.03,0.20,"Beneficio ajustado 2027e ~22.900 M$ (BPA guía 2,84–2,89 $)","Bajo","alta","e"),
 ("JPM","JPM","JPMorgan","Banca",2.72,60,0.20,0.05,0.10,0.03,0.25,"Beneficio 2026e ~60.000 M$ (3T: 15.300 M$; ROTCE 20%)","Medio: ciclo de crédito","alta","e"),
 ("V","V","Visa","Pagos",1.93,25.6,0.50,0.11,0.085,0.03,0.20,"Beneficio ejercicio 2026 ~25.600 M$ (BPA 13,27 $)","Bajo-medio: regulación de comisiones","alta","e"),
 ("ORCL","ORCL","Oracle","Software/Nube",2.95,21,0.25,0.20,0.10,0.03,0.30,"Beneficio 2027e ~21.000 M$ (BPA no GAAP guía 8,10 $; FCF negativo)","Alto: deuda e inversión en centros de datos","media","e"),
 ("MA","MA","Mastercard","Pagos",0.90,17.5,0.80,0.11,0.085,0.03,0.20,"Beneficio 2026e ~17.500 M$","Bajo-medio: regulación de comisiones","media","e"),
]
out = []
SH = {"PUIG": 568e0, "GRF": 687e0}  # millones de acciones totales (A+B); la capitalización publicada solo cuenta una clase
for t,y,n,sec,mc,p,E,roe,g,r,gt,m,base,risk,conf in ES:
    sh = SH.get(t, mc / p)
    v = lambda e,g_,r_,gt_: val(e,roe,g_,r_,gt_)/sh
    fv = v(E,g,r,gt); pes = v(E*0.9,max(g-0.03,0),r+0.0075,max(gt-0.005,0)); opt = v(E*1.05,g+0.02,r-0.0075,gt)
    out.append(dict(t=t,y=y,n=n,mk="ES",cur="EUR",sec=sec,fv=round(fv,3),pes=round(pes,3),opt=round(opt,3),m=m,
      buy=round(fv*(1-m),3),sell=round(fv*(1+m),3),g=g,r=r,base=base,risk=risk,conf=conf,p0=p))
CAJA = {"BRKB": 200}  # caja excedente sumada al valor (miles de millones $)
for t,y,n,sec,sh,E,roe,g,r,gt,m,base,risk,conf,mod in US:
    if mod.startswith("r:"):
        ml = float(mod[2:])
        f = lambda e,g_,r_,gt_: val_ing(e,g_,ml,r_,gt_)/sh
    else:
        f = lambda e,g_,r_,gt_: (val(e,roe,g_,r_,gt_)+CAJA.get(t,0))/sh
    fv = f(E,g,r,gt); pes = f(E*0.9,max(g-0.05 if mod!="e" else g-0.03,0),r+0.0075,max(gt-0.005,0)); opt = f(E*1.05,g+0.02 if mod=="e" else g+0.05,r-0.0075,gt)
    out.append(dict(t=t,y=y,n=n,mk="US",cur="USD",sec=sec,fv=round(fv,2),pes=round(pes,2),opt=round(opt,2),m=m,
      buy=round(fv*(1-m),2),sell=round(fv*(1+m),2),g=g,r=r,base=base,risk=risk,conf=conf,p0=None))
json.dump({"fecha_valoracion":"2026-12-04","empresas":out},open("data/valoraciones.json","w"),ensure_ascii=False,indent=1)
for d in out: print(f"{d['t']:5} fv {d['fv']:>9} pes {d['pes']:>9} opt {d['opt']:>9}  p0 {d['p0']}")
