// ============================================================
// BASE DE PROVEEDORES del PEDIDO ESPECIAL (pedido del dueño,
// 2026-12-15): planilla de proveedores que envió el dueño
// (proveedores.xlsx), embebida en el código por decisión suya
// para CONSULTA/visualización dentro del Pedido Especial.
// Para actualizar: reemplazar estos datos por la planilla nueva.
// ============================================================
export interface ProveedorBase {
  idEntidad: string;
  proveedor: string;
  vendedor: string;
  telefono: string; // solo dígitos, con código de país (595/55)
  email: string;
  correoAdm: string;
}

export const PROVEEDORES_BASE: ProveedorBase[] = [
  {
    "idEntidad": "7846",
    "proveedor": "ABACEL S.A.",
    "vendedor": "CLARA CACERES",
    "telefono": "595976994689",
    "email": "ccaceres@abacel.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "2563",
    "proveedor": "ABBA IMPORTACIONES & EXPORTACIONES S.R.L.",
    "vendedor": "RAFAEL",
    "telefono": "595974322417",
    "email": "rafaellopez@abba.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "4800",
    "proveedor": "AGRICOLA ALTO PARANA S.A.",
    "vendedor": "MARIZA",
    "telefono": "595975664444",
    "email": "mariza@agripar.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "2411",
    "proveedor": "ARTICO REPRESENTACIONES S.A.",
    "vendedor": "REINALDO PEREZ",
    "telefono": "595982667798",
    "email": "ejecutivoventas6artico@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "2409",
    "proveedor": "BARTHOLO E HIJOS S.R.L.",
    "vendedor": "JUAN AQUINO",
    "telefono": "595973448096",
    "email": "aquinolonj@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "32813",
    "proveedor": "BEST HOME S.A.",
    "vendedor": "GILBERTO CORONEL",
    "telefono": "595974629701",
    "email": "gilberto.coronel@ngosaeca.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "451099",
    "proveedor": "BONUS SOCIEDAD ANONIMA EMISORA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32823",
    "proveedor": "BRASGUAY S.R.L.",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "6865",
    "proveedor": "BRITAM S.A.",
    "vendedor": "RODOLFO MAIDANA",
    "telefono": "595994383629",
    "email": "ventascentral@britam.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32892",
    "proveedor": "CARDOZO RAMOS, ISABELLA LUJAN",
    "vendedor": "ZULMA GRADYS",
    "telefono": "595983736229",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32799",
    "proveedor": "CENTRO AGROPECUARIO S.A.",
    "vendedor": "HUGO",
    "telefono": "595983543111",
    "email": "prietohugo2021@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER ATHLETIC",
    "vendedor": "EVER",
    "telefono": "595991857854",
    "email": "einsfran@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER BICICLETAS",
    "vendedor": "DIEGO",
    "telefono": "595991857854",
    "email": "dielopez@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER ELETROLUX",
    "vendedor": "MIGUEL",
    "telefono": "595991857854",
    "email": "mcabrera@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER HAUSTEC",
    "vendedor": "DIEGO",
    "telefono": "595991857854",
    "email": "dielopez@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER HAUSTEC ELECT.",
    "vendedor": "CESAR",
    "telefono": "595991857854",
    "email": "Ccrotta@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER HISENSE",
    "vendedor": "DIEGO",
    "telefono": "595991857854",
    "email": "dielopez@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER HUSQVARNA",
    "vendedor": "DERLIS",
    "telefono": "595991857854",
    "email": "dgonzalez@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7",
    "proveedor": "CHACOMER MOTOS",
    "vendedor": "LUCAS",
    "telefono": "595991857854",
    "email": "lfarina@chacomer.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "3136",
    "proveedor": "COEXMA S.R.L.",
    "vendedor": "IVONE",
    "telefono": "595985373488",
    "email": "ivone@coexma.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "8987",
    "proveedor": "COMAGRO S.A.",
    "vendedor": "JOSE GONZALEZ",
    "telefono": "595986243341",
    "email": "jgonzalez@comagro.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "420007",
    "proveedor": "CONDOR EQUIPAMIENTOS S.R.L.",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32800",
    "proveedor": "CONFORT PARA EL HOGAR S.A.",
    "vendedor": "GILBERTO CORONEL",
    "telefono": "595974629701",
    "email": "gilberto.coronel@ngosaeca.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "13678",
    "proveedor": "CONSUMER DE JORGE TARTALLONE",
    "vendedor": "HENRIQUE",
    "telefono": "595986382199",
    "email": "enriquelegui1984@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "7824",
    "proveedor": "CONSUMER S.R.L",
    "vendedor": "HENRIQUE",
    "telefono": "595986382199",
    "email": "enriquelegui1984@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "32816",
    "proveedor": "DA SILVA DE OLIVEIRA, ELIANE",
    "vendedor": "JULIA DELGADO",
    "telefono": "595975826845",
    "email": "elianevillamayor@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "615069",
    "proveedor": "DELVALLE MELGAREJO, HECTOR FABIAN",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "9110",
    "proveedor": "ELECTROBRAS S.R.L",
    "vendedor": "JOSE AYALA",
    "telefono": "595983553272",
    "email": "administracion@groupelectrobras.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "5619",
    "proveedor": "ENVASES PARAGUAYOS S.A.",
    "vendedor": "JAVIER",
    "telefono": "595986358763",
    "email": "Ventascde@envapar.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "420021",
    "proveedor": "ESMART S.R.L.",
    "vendedor": "LUZ AQUINO",
    "telefono": "983434386",
    "email": "ventaseste@esmart.com.py",
    "correoAdm": "maria.mauger@esmart.com.py"
  },
  {
    "idEntidad": "452724",
    "proveedor": "EUSKERA S.R.L.",
    "vendedor": "CARLOS ORTEGA",
    "telefono": "595974111130",
    "email": "carlosortega@euskera.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32790",
    "proveedor": "FA MARINGA LTDA",
    "vendedor": "DANI",
    "telefono": "554399097511",
    "email": "dani@dbdcomex.com.br",
    "correoAdm": ""
  },
  {
    "idEntidad": "7516",
    "proveedor": "FABRETTI E PARISE S.A.",
    "vendedor": "MAIKO ENRIQUE",
    "telefono": "595983113359",
    "email": "sacparise@hotmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "8806",
    "proveedor": "GLOBO IMPORT EXPORT S.A.",
    "vendedor": "KIMBERLI CARDOZO",
    "telefono": "595986463531",
    "email": "Kimberli_cardozo@globo.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32882",
    "proveedor": "GONZALEZ AYALA, LUCIANA",
    "vendedor": "LUCIANA",
    "telefono": "595981054544",
    "email": "elegancyhouse2@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "615034",
    "proveedor": "IMPLEMENTOS Y MAQUINARIAS AGRICOLAS SRL (IMAG SRL)",
    "vendedor": "GILBERTO BARBOZA",
    "telefono": "595985107848",
    "email": "gbarboza@imag.com.py",
    "correoAdm": "cobranzas@imag.com.py"
  },
  {
    "idEntidad": "7357",
    "proveedor": "INVERFIN S.A.E.C.A.",
    "vendedor": "GUIDO",
    "telefono": "595984548523",
    "email": "guido.inverfin@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "96271",
    "proveedor": "KOZAR DE ANDRADE, EVELIN KIARA",
    "vendedor": "KIARA KOZAR",
    "telefono": "595982895295",
    "email": "kiara.kozar_987@hotmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "2454",
    "proveedor": "LA YUTEÑA S.A.",
    "vendedor": "VANESSA ALARCON",
    "telefono": "595984302203",
    "email": "vanessa.alarcon@layutena.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "4245",
    "proveedor": "LASER IMPORT S.A.",
    "vendedor": "JORGE DAVID",
    "telefono": "595982840274",
    "email": "JorgeDavid-Gonzalez@laserimport.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32849",
    "proveedor": "MADETEC MÓVEIS LTDA",
    "vendedor": "ANDERSON POSSARI",
    "telefono": "554195437445",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "3494",
    "proveedor": "MAQUICENTER S.A.",
    "vendedor": "NELSON",
    "telefono": "595972680215",
    "email": "nelson.patino@maquicenter.com.py2",
    "correoAdm": ""
  },
  {
    "idEntidad": "32896",
    "proveedor": "MARAFON MOVEIS LTDA",
    "vendedor": "GABRIEL PIVA",
    "telefono": "554991354017",
    "email": "marafon@marafonmoveis.som.br",
    "correoAdm": ""
  },
  {
    "idEntidad": "32893",
    "proveedor": "MATRIX - INDUSTRIA E COMERCIO DE MOVEIS LTDA.",
    "vendedor": "DANI",
    "telefono": "554399097511",
    "email": "dani@dbdcomex.com.br",
    "correoAdm": ""
  },
  {
    "idEntidad": "420044",
    "proveedor": "MAXIMUEBLES S.A.",
    "vendedor": "VICTOR",
    "telefono": "595983329255",
    "email": "victormaximuebles@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "5392",
    "proveedor": "MELLA S.A.",
    "vendedor": "JUAN",
    "telefono": "595983278065",
    "email": "carlosmellasa@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "420062",
    "proveedor": "METALES Y SERVICIOS E.A.S. UNIPERSONAL",
    "vendedor": "DERLIS RAMON",
    "telefono": "595971746938",
    "email": "aguileraderlisramon740@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "32912",
    "proveedor": "MOBLER - IND. E COM. DE MOVEIS E ESTOFADOS LTDA",
    "vendedor": "NATHÃN GABRIEL",
    "telefono": "554396895194",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "32917",
    "proveedor": "MODULINEA E.A.S.",
    "vendedor": "VICTOR",
    "telefono": "595976796876",
    "email": "modulineaeas@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "32839",
    "proveedor": "MOLUFAN INDUSTRIA E COMERCIO DE ESTOFADOS LTDA",
    "vendedor": "MARCELO",
    "telefono": "554384144613",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "305485",
    "proveedor": "MOTOS MENDES S.A",
    "vendedor": "LUCAS SAKUMA",
    "telefono": "595983470711",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "9880",
    "proveedor": "MOVEL MAX IMPORT S.A.",
    "vendedor": "MOACIR DIAS",
    "telefono": "595985377272",
    "email": "moacirdias1305@gmail.com",
    "correoAdm": "mmeinerz@movelmax.com.py."
  },
  {
    "idEntidad": "8669",
    "proveedor": "MURIANA S.A",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "7239",
    "proveedor": "MUSIC HALL S.A.E.C.A",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "9384",
    "proveedor": "N M ESPUMA SOCIEDAD ANONIMA",
    "vendedor": "ELEANDRO",
    "telefono": "595983173815",
    "email": "ventas1@nugar.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32897",
    "proveedor": "NADIRA S.A.",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32848",
    "proveedor": "NICIOLI INDUSTRIA E COMÉRCIO DE MÓVEIS LTDA",
    "vendedor": "ANDERSON POSSARI",
    "telefono": "554195437445",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "2410",
    "proveedor": "NICOLAS GONZALEZ ODDONE SA EMISORA DE CAPITAL ABIERTO",
    "vendedor": "GILBERTO CORONEL",
    "telefono": "595974629701",
    "email": "gilberto.coronel@ngosaeca.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "7075",
    "proveedor": "NUGAR S.A.",
    "vendedor": "ELEANDRO",
    "telefono": "595983173815",
    "email": "ventas1@nugar.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "451934",
    "proveedor": "PARAGUAY INDUSTRIAL COMERCIAL S.A.",
    "vendedor": "LILIAN",
    "telefono": "595981161946",
    "email": "ljimenez@colchonexparana.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32840",
    "proveedor": "PERFAN - IND E COM DE MOVEIS LTDA",
    "vendedor": "PEDRO",
    "telefono": "554388022002",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "6256",
    "proveedor": "PETERSEN INDUSTRIA Y HOGAR S.A.",
    "vendedor": "CARLOS VAZQUEZ",
    "telefono": "595983409839",
    "email": "Carlos.vazquez@petersen.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "451625",
    "proveedor": "PICANCIO, GENIVAL",
    "vendedor": "GENIVAL",
    "telefono": "595982309200",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32895",
    "proveedor": "POPENO IMPORT EXPORT S.R.L.",
    "vendedor": "CAROLINA VILLAR",
    "telefono": "595975461844",
    "email": "ventascarolina@condorequipamientos.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "ID Entidad",
    "proveedor": "Proveedores",
    "vendedor": "Vendedor",
    "telefono": "",
    "email": "E-mail",
    "correoAdm": ""
  },
  {
    "idEntidad": "40979",
    "proveedor": "QUEEN ANNE S.A.",
    "vendedor": "-",
    "telefono": "595981726488",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "451960",
    "proveedor": "RMX IMP-EXP S.R.L.",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "420059",
    "proveedor": "RURAL MAKRO IMPORT-EXPORT SOCIEDAD ANONIMA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32815",
    "proveedor": "SANTOS ANDIRÁ INDÚSTRIA DE MÓVEIS LTDA.",
    "vendedor": "ANDERSON POSSARI",
    "telefono": "554195437445",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "420034",
    "proveedor": "SEGEL LOGISTICA S.A.",
    "vendedor": "ADRIAN ROSSI",
    "telefono": "595992268064",
    "email": "arosso@segel.com.py",
    "correoAdm": ""
  },
  {
    "idEntidad": "32884",
    "proveedor": "SOLAR MOVEIS LTDA",
    "vendedor": "NATHÃN GABRIEL",
    "telefono": "554396895194",
    "email": "",
    "correoAdm": ""
  },
  {
    "idEntidad": "420037",
    "proveedor": "SORIANO SOCIEDAD ANONIMA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "32860",
    "proveedor": "SYOPAR SA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "454311",
    "proveedor": "TODEGOL SOCIEDAD ANONIMA",
    "vendedor": "KEVIN FLEITAS",
    "telefono": "595994205409",
    "email": "kfleitas@todegol.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "32824",
    "proveedor": "UP SOCIEDAD ANONIMA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "604228",
    "proveedor": "VENTURIO SOCIEDAD ANONIMA",
    "vendedor": "-",
    "telefono": "",
    "email": "-",
    "correoAdm": ""
  },
  {
    "idEntidad": "48395",
    "proveedor": "YJHOBY S.A.",
    "vendedor": "ANDERSON",
    "telefono": "554499668062",
    "email": "pedidoshow2024@gmail.com",
    "correoAdm": ""
  },
  {
    "idEntidad": "18301",
    "proveedor": "ZANTUTI, RODRIGO",
    "vendedor": "RODRIGO",
    "telefono": "595983651605",
    "email": "moveis-america@hotmail.com",
    "correoAdm": ""
  }
];
