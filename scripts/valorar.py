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
 ("TEF","TEF.MC","Telefónica","Telecom.",19289.89,3.402,2100,None,0.02,0.10,0.01,0.35,"FCF normalizado ~2.100 M€ tras cupones de híbridos y arrendamientos (guía 2026 ~3.100 M€ antes de ellos)","Alto: deuda neta 25.186 M€ (5 veces el EBITDA)","baja"),
 ("ACS","ACS.MC","ACS","Construcción",24661.71,89.50,1155,0.25,0.08,0.09,0.025,0.25,"Beneficio ordinario 2026e hasta 1.155 M€ (9M: 789 M€, +35%)","Medio: contratos y centros de datos en EE. UU.","media"),
 ("ACX","ACX.MC","Acerinox","Siderurgia",4213.77,16.94,232,0.08,0.03,0.10,0.015,0.35,"Beneficio 2026e ~232 M€ (9M: 162 M€)","Alto: cíclica, aranceles","baja"),
 ("ANA","ANA.MC","Acciona","Infraestructuras",11530.87,210.20,550,0.10,0.05,0.09,0.02,0.30,"Beneficio normalizado ~550 M€ (sin plusvalías; 2025: 803 M€)","Alto: rotación de activos y deuda","baja"),
 ("ANE","ANE.MC","Acciona Energía","Renovables",7053.83,21.76,300,0.08,0.04,0.085,0.02,0.30,"Beneficio normalizado ~300 M€ (sin ventas de activos)","Alto: precios eléctricos","baja"),
 ("BKT","BKT.MC","Bankinter","Banca",13424.57,14.95,1200,0.19,0.04,0.095,0.025,0.25,"Beneficio 2026e ~1.200 M€ (9M: 901 M€, +11%)","Medio: tipos de interés","alta"),
 ("CLNX","CLNX.MC","Cellnex","Telecom. infra",16954.63,25.47,1300,None,0.04,0.085,0.02,0.30,"Caja recurrente para el accionista ~1.300 M€ (RLFCF 9M: 1.390 M€)","Alto: deuda elevada","media"),
 ("COL","COL.MC","Colonial","Inmobiliaria",3048.29,4.954,215,None,0.02,0.08,0.015,0.30,"Beneficio recurrente 2026e ~215 M€ (9M: 162 M€)","Medio: oficinas, tipos","media"),
 ("ELE","ELE.MC","Endesa","Eléctrica",43930.37,42.18,2400,0.30,0.03,0.08,0.02,0.20,"Beneficio ordinario 2026e >2.400 M€ (9M: 2.125 M€)","Medio-bajo: regulación","alta"),
 ("ENG","ENG.MC","Enagás","Gas regulado",4417.15,16.88,235,0.08,0.0,0.08,0.01,0.25,"Beneficio recurrente 2026e ~235 M€","Medio: marco regulatorio","media"),
 ("FDR","FDR.MC","Fluidra","Piscinas",3350.73,17.43,290,0.12,0.06,0.09,0.025,0.25,"Beneficio ajustado 2026e ~290 M€ (9M: 221 M€)","Medio: construcción de piscinas","media"),
 ("GRF","GRF.MC","Grifols","Farmacia",4228.06,9.932,520,0.12,0.05,0.10,0.025,0.35,"Beneficio 2026e ~520 M€ (9M: 390 M€, +28%)","Alto: deuda neta ~9.000 M€","media"),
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
 ("SCYR","SCYR.MC","Sacyr","Concesiones",3219.90,3.988,160,0.12,0.06,0.09,0.025,0.30,"Beneficio 2026e ~160 M€ (9M: 116 M€, +87%)","Alto: deuda de proyectos; el modelo infravalora concesiones","baja"),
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
 ("ORCL","ORCL","Oracle","Software/Nube",2.95,21,0.25,0.20,0.11,0.03,0.35,"Beneficio 2027e ~21.000 M$ (BPA no GAAP guía 8,10 $; FCF negativo)","Alto: deuda (3,8 veces el EBITDA) e inversión en centros de datos","baja","e"),
 ("MA","MA","Mastercard","Pagos",0.90,17.5,0.80,0.11,0.085,0.03,0.20,"Beneficio 2026e ~17.500 M$","Bajo-medio: regulación de comisiones","media","e"),
]
out = []
SH = {"PUIG": 568e0, "GRF": 687e0}  # millones de acciones totales (A+B); la capitalización publicada solo cuenta una clase
for t,y,n,sec,mc,p,E,roe,g,r,gt,m,base,risk,conf in ES:
    sh = SH.get(t, mc / p)
    v = lambda e,g_,r_,gt_: val(e,roe,g_,r_,gt_)/sh
    fv = v(E,g,r,gt); pes = v(E*0.95,max(g-0.015,0),r+0.0025,gt); opt = v(E*1.03,g+0.01,r-0.0025,gt)
    out.append(dict(t=t,y=y,n=n,mk="ES",cur="EUR",sec=sec,fv=round(fv,3),pes=round(pes,3),opt=round(opt,3),m=m,
      buy=round(fv*(1-m),3),sell=round(fv*(1+m),3),g=g,r=r,base=base,risk=risk,conf=conf,p0=p))
CAJA = {"BRKB": 200}  # caja excedente sumada al valor (miles de millones $)
for t,y,n,sec,sh,E,roe,g,r,gt,m,base,risk,conf,mod in US:
    if mod.startswith("r:"):
        ml = float(mod[2:])
        f = lambda e,g_,r_,gt_: val_ing(e,g_,ml,r_,gt_)/sh
    else:
        f = lambda e,g_,r_,gt_: (val(e,roe,g_,r_,gt_)+CAJA.get(t,0))/sh
    fv = f(E,g,r,gt); pes = f(E*0.95,max(g-0.025 if mod!="e" else g-0.015,0),r+0.0025,gt); opt = f(E*1.03,g+0.01 if mod=="e" else g+0.025,r-0.0025,gt)
    out.append(dict(t=t,y=y,n=n,mk="US",cur="USD",sec=sec,fv=round(fv,2),pes=round(pes,2),opt=round(opt,2),m=m,
      buy=round(fv*(1-m),2),sell=round(fv*(1+m),2),g=g,r=r,base=base,risk=risk,conf=conf,p0=None))

# ---- Ampliación al S&P 100 (4-dic-2026) ----
# Fuente: companiesmarketcap.com (capitalización, precio y beneficio antes de impuestos de los últimos 12 meses).
# Beneficio neto estimado = BAI × 0,80 (tipo efectivo ~20%), salvo cuando se indica uno normalizado (cargos extraordinarios, ciclo, etc.).
SEC = { # roe, g, r, gt, m
 "staples":(0.40,0.04,0.075,0.03,0.20),"pharma":(0.30,0.04,0.08,0.025,0.25),"medtech":(0.18,0.07,0.08,0.03,0.20),
 "bank":(0.13,0.05,0.10,0.03,0.25),"invbank":(0.14,0.06,0.105,0.03,0.30),"semi":(0.30,0.10,0.10,0.03,0.30),
 "software":(0.30,0.12,0.09,0.03,0.30),"tech":(0.30,0.06,0.085,0.03,0.20),"industrial":(0.30,0.06,0.09,0.03,0.25),
 "defense":(0.30,0.06,0.08,0.03,0.20),"energy":(0.12,0.02,0.09,0.01,0.35),"utility":(0.15,0.06,0.075,0.025,0.20),
 "telecom":(0.15,0.01,0.085,0.01,0.25),"retail":(0.40,0.06,0.08,0.03,0.20),"media":(0.20,0.05,0.09,0.025,0.25),
 "health":(0.18,0.06,0.085,0.03,0.25),"fin":(0.25,0.08,0.09,0.03,0.25),
}
SECN = {"staples":"Consumo básico","pharma":"Farmacia","medtech":"Tecnología médica","bank":"Banca","invbank":"Banca de inversión",
 "semi":"Semiconductores","software":"Software","tech":"Tecnología","industrial":"Industria","defense":"Defensa/Aeroespacial",
 "energy":"Energía","utility":"Eléctrica","telecom":"Telecom.","retail":"Distribución","media":"Medios","health":"Salud","fin":"Servicios financieros"}
RISK = {"staples":"Bajo","pharma":"Medio: patentes y precios de fármacos","medtech":"Bajo-medio","bank":"Medio: ciclo de crédito",
 "invbank":"Medio-alto: ciclo de mercados","semi":"Alto: cíclica","software":"Medio-alto: competencia de la IA","tech":"Medio",
 "industrial":"Medio: cíclica","defense":"Bajo-medio: presupuesto público","energy":"Alto: precio del crudo","utility":"Bajo: regulada, deuda",
 "telecom":"Medio: deuda","retail":"Bajo-medio","media":"Medio","health":"Medio: regulación","fin":"Medio"}
# t, yahoo, nombre, sector, cap (miles de M$), precio, BAI 12m (miles de M$), beneficio normalizado (None = BAI×0,8), ajustes {g, roe, m, conf}, nota
US2 = [
 ("ABBV","ABBV","AbbVie","pharma",504.83,285.60,12.81,18,{"g":0.06},"cargos por I+D adquirida"),
 ("ABT","ABT","Abbott","medtech",176.84,102.11,7.21,8.5,{},"sin amortización de adquisiciones"),
 ("ACN","ACN","Accenture","tech",152.36,257.92,11.67,None,{"g":0.05},""),
 ("ADBE","ADBE","Adobe","software",84.77,217.81,9.54,None,{"g":0.07},""),
 ("AMAT","AMAT","Applied Materials","semi",273.06,344.08,11.10,None,{},""),
 ("AMD","AMD","AMD","semi",811.69,490.43,8.26,11,{"g":0.30,"conf":"baja"},"sin amortización de adquisiciones"),
 ("AMGN","AMGN","Amgen","pharma",258.29,477.52,11.05,10,{},"sin amortización de adquisiciones"),
 ("AMT","AMT","American Tower","fin",84.30,181.78,5.30,4.9,{"roe":None,"g":0.05,"r":0.08},"caja (AFFO) ~4.900 M$"),
 ("ANET","ANET","Arista Networks","tech",254.13,201.15,5.82,None,{"g":0.20,"m":0.30},""),
 ("AXP","AXP","American Express","fin",209.92,313.06,15.47,None,{"g":0.09,"roe":0.30},""),
 ("BA","BA","Boeing","defense",135.52,171.02,3.02,5.0,{"g":0.12,"m":0.35,"conf":"baja"},"en recuperación; normalizado"),
 ("BAC","BAC","Bank of America","bank",327.69,47.49,42.21,None,{},""),
 ("BKNG","BKNG","Booking","retail",110.00,147.92,9.24,None,{"g":0.09,"roe":1.0,"r":0.085},""),
 ("BLK","BLK","BlackRock","fin",178.87,1158,10.35,None,{"g":0.07,"roe":0.15},""),
 ("BMY","BMY","Bristol Myers Squibb","pharma",129.04,63.13,11.33,None,{"g":0.0},""),
 ("BNY","BNY","BNY Mellon","bank",99.58,147.99,7.89,None,{"g":0.06},""),
 ("C","C","Citigroup","bank",194.68,117.62,24.70,None,{"roe":0.10},""),
 ("CAT","CAT","Caterpillar","industrial",272.77,596.11,15.54,None,{"roe":0.45,"m":0.30},""),
 ("CMCSA","CMCSA","Comcast","media",88.45,24.91,13.95,None,{"g":0.01,"roe":0.15},""),
 ("COF","COF","Capital One","bank",107.95,179.46,13.18,None,{"g":0.06},""),
 ("COP","COP","ConocoPhillips","energy",162.58,137.51,17.67,None,{},""),
 ("COST","COST","Costco","retail",485.34,1095,12.39,None,{"g":0.10,"roe":0.30,"r":0.075},""),
 ("CRM","CRM","Salesforce","software",150.51,182.88,12.41,None,{"g":0.09},""),
 ("CSCO","CSCO","Cisco","tech",429.96,109.06,17.47,16,{"g":0.07},""),
 ("CVS","CVS","CVS Health","health",109.15,85.31,15.18,7.5,{"g":0.05,"roe":0.10},"sin extraordinarios"),
 ("CVX","CVX","Chevron","energy",414.30,212.33,40.21,22,{},"normalizado a mitad de ciclo, con Hess"),
 ("DE","DE","Deere","industrial",179.51,665.79,9.33,None,{"roe":0.30},""),
 ("DELL","DELL","Dell","tech",239.18,376.18,15.37,None,{"g":0.10,"roe":0.50,"m":0.30},""),
 ("DHR","DHR","Danaher","medtech",160.67,228.38,5.17,7.0,{"roe":0.12},"sin amortización de adquisiciones"),
 ("DIS","DIS","Disney","media",221.95,129.95,14.54,None,{"g":0.07,"roe":0.12},""),
 ("DUK","DUK","Duke Energy","utility",102.41,131.35,10.61,5.2,{},"beneficio ordinario"),
 ("EMR","EMR","Emerson","industrial",92.98,169.50,3.69,3.6,{"g":0.07},"sin amortización de adquisiciones"),
 ("FDX","FDX","FedEx","industrial",76.09,324.91,6.53,None,{"g":0.05,"roe":0.15},""),
 ("GD","GD","General Dynamics","defense",101.10,374.17,5.97,None,{"roe":0.18},""),
 ("GE","GE","GE Aerospace","defense",350.86,339.54,11.74,None,{"g":0.12,"roe":0.40},""),
 ("GEV","GEV","GE Vernova","industrial",222.69,841.39,8.91,None,{"g":0.20,"roe":0.30,"m":0.30,"conf":"baja"},""),
 ("GILD","GILD","Gilead","pharma",216.07,174.21,-2.54,9.5,{"g":0.04},"sin cargo por I+D adquirida (BAI 12m negativo)"),
 ("GM","GM","General Motors","industrial",68.81,81.58,4.60,8.0,{"g":0.02,"r":0.11,"roe":0.12,"m":0.35},"beneficio ajustado sin cargos"),
 ("GS","GS","Goldman Sachs","invbank",243.02,842.57,24.73,None,{},""),
 ("HD","HD","Home Depot","retail",354.10,354.87,21.16,None,{"g":0.05,"roe":1.0},""),
 ("IBM","IBM","IBM","tech",259.59,274.67,10.50,10,{"g":0.05},"beneficio operativo"),
 ("INTC","INTC","Intel","semi",335.16,63.06,-9.26,6.0,{"g":0.15,"m":0.35,"conf":"baja"},"pérdidas; beneficio de recuperación supuesto"),
 ("INTU","INTU","Intuit","software",71.79,272.51,6.27,None,{"g":0.11},""),
 ("ISRG","ISRG","Intuitive Surgical","medtech",145.24,419.00,3.73,None,{"g":0.15,"roe":0.18,"m":0.25},""),
 ("JNJ","JNJ","Johnson & Johnson","pharma",636.44,264.38,18.72,24,{"g":0.05},"sin cargos por litigios"),
 ("KO","KO","Coca-Cola","staples",408.03,94.85,19.41,None,{"g":0.05},""),
 ("LIN","LIN","Linde","industrial",242.63,528.52,9.58,None,{"g":0.07,"roe":0.18,"r":0.08,"m":0.20},""),
 ("LMT","LMT","Lockheed Martin","defense",142.82,618.28,7.65,None,{"g":0.05,"roe":0.60},""),
 ("LOW","LOW","Lowe's","retail",133.57,238.08,10.37,None,{"g":0.04,"roe":1.0},""),
 ("LRCX","LRCX","Lam Research","semi",263.50,210.94,9.71,None,{"g":0.10},""),
 ("MCD","MCD","McDonald's","retail",198.32,281.00,11.18,None,{"g":0.06,"roe":1.0,"r":0.075},""),
 ("MDLZ","MDLZ","Mondelez","staples",84.12,66.46,4.11,4.5,{"g":0.05,"roe":0.15},"normalizado (cacao)"),
 ("MDT","MDT","Medtronic","medtech",122.87,96.06,7.32,7.0,{"g":0.05,"roe":0.12},"sin amortización de adquisiciones"),
 ("MMM","MMM","3M","industrial",98.67,190.97,4.42,4.5,{"g":0.05,"roe":0.40},"beneficio ajustado"),
 ("MO","MO","Altria","staples",128.30,77.13,11.77,None,{"g":0.0,"roe":None,"r":0.085,"m":0.25},""),
 ("MRK","MRK","Merck","pharma",351.91,142.75,6.72,20,{"g":0.03},"sin cargos por adquisiciones"),
 ("MS","MS","Morgan Stanley","invbank",271.54,173.73,26.14,None,{"roe":0.16},""),
 ("MU","MU","Micron","semi",863.79,761.10,99.77,40,{"g":0.08,"m":0.35,"conf":"baja"},"normalizado a mitad de ciclo (2026 es pico de memoria)"),
 ("NEE","NEE","NextEra Energy","utility",183.38,87.44,10.01,None,{"g":0.07},""),
 ("NFLX","NFLX","Netflix","media",245.47,59.78,18.55,None,{"g":0.13,"roe":0.40,"m":0.30},""),
 ("NOW","NOW","ServiceNow","software",143.30,138.61,2.42,3.5,{"g":0.18,"roe":None,"conf":"baja"},"caja libre tras retribución en acciones"),
 ("PANW","PANW","Palo Alto Networks","software",331.65,403.96,0.53,3.0,{"g":0.15,"roe":None,"conf":"baja"},"caja libre tras retribución en acciones"),
 ("PEP","PEP","PepsiCo","staples",190.11,139.51,14.83,None,{"g":0.03,"r":0.08},""),
 ("PFE","PFE","Pfizer","pharma",161.41,28.32,6.96,11,{"g":0.0},"sin cargos extraordinarios"),
 ("PG","PG","Procter & Gamble","staples",405.95,175.15,21.26,None,{"g":0.05,"roe":0.30},""),
 ("PLTR","PLTR","Palantir","software",437.97,181.77,3.73,None,{"g":0.35,"m":0.40,"conf":"baja"},""),
 ("PM","PM","Philip Morris","staples",293.10,188.05,17.21,None,{"g":0.06,"roe":None,"r":0.08},""),
 ("QCOM","QCOM","Qualcomm","semi",180.86,169.03,10.10,11,{"g":0.04},"sin cargo fiscal extraordinario"),
 ("RTX","RTX","RTX","defense",277.29,205.49,12.47,None,{"g":0.08,"roe":0.15},""),
 ("SBUX","SBUX","Starbucks","retail",124.72,109.40,3.63,4.0,{"g":0.08,"roe":1.0},"en reestructuración"),
 ("SCHW","SCHW","Charles Schwab","fin",156.25,90.53,13.05,None,{"g":0.08,"roe":0.18},""),
 ("SNDK","SNDK","Sandisk","semi",115.10,101.12,22.21,8,{"g":0.06,"m":0.35,"conf":"baja"},"normalizado a mitad de ciclo"),
 ("SO","SO","Southern Company","utility",111.94,96.15,5.68,None,{},""),
 ("T","T","AT&T","telecom",154.19,22.89,18.18,14,{"roe":None},"caja libre normalizada"),
 ("TMO","TMO","Thermo Fisher","medtech",257.32,694.51,7.89,9.5,{"roe":0.13},"sin amortización de adquisiciones"),
 ("TMUS","TMUS","T-Mobile US","telecom",178.72,168.72,18.96,None,{"g":0.05,"roe":0.20},""),
 ("TXN","TXN","Texas Instruments","semi",269.22,294.63,8.69,None,{"g":0.08,"r":0.085},""),
 ("UBER","UBER","Uber","software",133.41,65.34,4.91,8,{"g":0.15,"roe":None},"caja libre"),
 ("UNH","UNH","UnitedHealth","health",325.22,362.97,19.73,None,{"g":0.07,"roe":0.20},""),
 ("UNP","UNP","Union Pacific","industrial",179.43,301.96,9.91,None,{"g":0.05,"roe":0.40,"r":0.08,"m":0.20},""),
 ("UPS","UPS","UPS","industrial",101.43,119.13,5.82,None,{"g":0.02,"roe":0.30},""),
 ("USB","USB","U.S. Bancorp","bank",88.72,56.94,10.47,None,{},""),
 ("VZ","VZ","Verizon","telecom",196.57,47.43,21.93,None,{"roe":0.20},""),
 ("WFC","WFC","Wells Fargo","bank",243.32,81.06,27.65,None,{},""),
 ("XOM","XOM","ExxonMobil","energy",658.26,161.37,55.65,33,{},"normalizado a mitad de ciclo"),
]
def mm(x): return f"{x*1000:,.0f}".replace(",", ".")
for t,y,n,sk,cap,pr,bai,En,adj,nota in US2:
    roe,g,r,gt,m = SEC[sk]
    roe = adj.get("roe",roe); g = adj.get("g",g); r = adj.get("r",r); m = adj.get("m",m)
    sh = cap/pr; E = En if En is not None else bai*0.8
    f = lambda e,g_,r_,gt_: val(e,roe,g_,r_,gt_)/sh
    fv = f(E,g,r,gt); pes = f(E*0.95,max(g-0.015,0),r+0.0025,gt); opt = f(E*1.03,g+0.01,r-0.0025,gt)
    base = (f"Beneficio normalizado ~{mm(E)} M$ ({nota}; BAI 12 meses: {mm(bai)} M$)" if En is not None
            else f"Beneficio neto estimado ~{mm(E)} M$ (BAI 12 meses: {mm(bai)} M$ × 0,8)")
    out.append(dict(t=t,y=y,n=n,mk="US",cur="USD",sec=SECN[sk],fv=round(fv,2),pes=round(pes,2),opt=round(opt,2),m=m,
      buy=round(fv*(1-m),2),sell=round(fv*(1+m),2),g=g,r=r,base=base,risk=RISK[sk],conf=adj.get("conf","media"),p0=round(pr,2)))

# ---- Materias primas (4-dic-2026) ----
# Valor de referencia = precio de equilibrio a largo plazo: coste total del productor marginal (curva de costes) más la prima
# necesaria para que entre nueva oferta (precio de incentivo). No hay flujos de caja que descontar.
MP = [ # t, yahoo, nombre, unidad, valor, margen, base, riesgo, fiabilidad
 ("ORO","GC=F","Oro","por onza",3200,0.35,"Coste total del productor marginal ~2.600 $/oz (AISC medio récord 1.930 $/oz en el 2T 2026) + prima de incentivo","Muy alto: activo monetario; lo mueven los bancos centrales y los tipos reales, no el coste","baja"),
 ("PLATA","SI=F","Plata","por onza",35,0.35,"Precio de incentivo ~35 $/oz (el 70% se extrae como subproducto)","Muy alto: mitad metal industrial, mitad refugio","baja"),
 ("PLATINO","PL=F","Platino","por onza",1500,0.35,"Coste del productor marginal sudafricano + incentivo ~1.500 $/oz","Alto: depende del motor diésel e híbrido","baja"),
 ("COBRE","HG=F","Cobre","por libra",5.0,0.30,"Precio de incentivo a largo plazo ~5,0 $/lb (~11.000 $/t) para nuevas minas","Alto: China, aranceles y escasez de concentrado","media"),
 ("URANIO","UX=F","Uranio","por libra",90,0.30,"Precio de incentivo ~90 $/lb U3O8 (contrato a largo plazo ~97 $/lb)","Alto: mercado pequeño y poco líquido","media"),
 ("BRENT","BZ=F","Petróleo Brent","por barril",70,0.30,"Coste de la producción marginal (esquisto de EE. UU. y aguas profundas) ~65–70 $/barril","Alto: OPEP+ y geopolítica","media"),
 ("GAS","NG=F","Gas natural (EE. UU.)","por MMBtu",3.75,0.35,"Coste de equilibrio de los productores de EE. UU. ~3,5–4 $/MMBtu","Muy alto: clima y exportaciones de GNL","media"),
 ("ALUMINIO","ALI=F","Aluminio","por tonelada",2600,0.25,"Coste del productor marginal (energía) ~2.400–2.700 $/t","Medio-alto: China y energía","media"),
 ("TRIGO","ZW=F","Trigo","por bushel",6.0,0.25,"Coste de producción en EE. UU. y Europa ~6 $/bushel","Alto: cosechas y clima","media"),
 ("MAIZ","ZC=F","Maíz","por bushel",4.5,0.25,"Coste de producción en EE. UU. ~4,5 $/bushel","Alto: cosechas, clima y biocombustibles","media"),
]
for t,y,n,u,fv,m,base,risk,conf in MP:
    out.append(dict(t=t,y=y,n=n,mk="MP",cur="USD",u=u,sec="Materia prima · precio "+u,**({"div":100} if t in ("TRIGO","MAIZ") else {}),fv=fv,pes=round(fv*0.85,4),opt=round(fv*1.15,4),m=m,
      buy=round(fv*(1-m),4),sell=round(fv*(1+m),4),g=0,r=0,base=base,risk=risk,conf=conf,p0=None))

# Contraste con los analistas (no se usa su objetivo, solo como límite de cordura):
# el valor no supera en más de un 10% su objetivo más alto ni baja de la mitad de su objetivo más bajo.
try:
    AN = json.load(open("data/analistas.json"))["datos"]
except Exception:
    AN = {}
for e in out:
    a = AN.get(e["t"])
    if e["mk"] == "MP" or not a or not a.get("n") or a["n"] < 5: continue
    k = 1
    techo = min(a["hi"] * 1.1, a["m"] * 1.6) if a.get("hi") and a.get("m") else None
    if techo and e["fv"] > techo:
        k = techo / e["fv"]; e["base"] += f". Limitado por el consenso de {a['n']} analistas (como mucho su objetivo más alto +10% o su media +60%)"
    elif a.get("lo") and e["fv"] < a["lo"] * 0.5:
        k = a["lo"] * 0.5 / e["fv"]; e["base"] += f". Elevado a la mitad del objetivo más bajo de {a['n']} analistas: el beneficio actual no refleja el crecimiento que descuenta el mercado"
    if k != 1:
        for c in ("fv", "pes", "opt", "buy", "sell"): e[c] = round(e[c] * k, 4)
        e["conf"] = "baja"

json.dump({"fecha_valoracion":"2026-12-04","empresas":out},open("data/valoraciones.json","w"),ensure_ascii=False,indent=1)
for d in out: print(f"{d['t']:5} fv {d['fv']:>9} pes {d['pes']:>9} opt {d['opt']:>9}  p0 {d['p0']}")
