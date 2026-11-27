import { Map } from "/src/js/modular/map.js";
import { LineGraph } from "/src/js/modular/line.js";
import { Delaunay } from "https://cdn.skypack.dev/d3-delaunay@6";

// language, locale, time, browser
var language = d3.select('html').attr('lang');
var parseTime = d3.timeParse("%Y-%m-%d");
var parseTimeAdminDist = d3.timeParse("%Y-%m-%d %H:%M");
var parseTimeReverse = d3.timeParse("%d-%m-%Y");
var parseTimeLong = d3.timeParse("%Y-%m-%d %H %M");
var parseTimeMonthDay = d3.timeParse("%m-%d");
var formatTime = d3.timeFormat("%d %b %Y");
var formatTimeAdminDist = d3.timeFormat("%Y-%m-%d");
var formatTimeLong = d3.timeFormat("%B %e, %Y");
var formatTimeMonthDay = d3.timeFormat("%B %e");
var locale;
// var formatTimeFR;
var localeFormatter;
var numberFormat, percentFormat;
let isIE = /*@cc_on!@*/ false || !!document.documentMode;
if (/Edge\/\d./i.test(navigator.userAgent))
	isIE = true;
var table;
const pageLength = 5;

// detect language
if (language == "en") {
	numberFormat = d3.format(",d");
	percentFormat = d3.format(",.2f");
}
else {
	locale = {
		"dateTime": "%a %e %b %Y %X",
		"date": "%Y-%m-%d",
		"time": "%H:%M:%S",
		"periods": ["", ""],
		"days": ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
		"shortDays": ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."],
		"months": ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
		"shortMonths": ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juill", "août", "sept.", "oct.", "nov.", "déc."],
		"decimal": ",",
		"thousands": " ",
		"grouping": [3]
	}
	// create custom locale formatter for time from the given locale options
	d3.timeFormatDefaultLocale(locale);
	// create custom locale formatter for numbers from the given locale options
	localeFormatter = d3.formatDefaultLocale(locale);
	formatTime = d3.timeFormat("%d %b %Y");
	formatTimeAdminDist = d3.timeFormat("%Y-%m-%d");
	formatTimeLong = d3.timeFormat("%e %B %Y");
	formatTimeMonthDay = d3.timeFormat("%e %B");
	numberFormat = localeFormatter.format(",d");
	percentFormat = localeFormatter.format(",.2f");
}

// helper functions
Math.log10 = Math.log10 || function(x) {
	return Math.log(x) * Math.LOG10E;
}

// get length of number in characters
function getlength(number) {
	if (number == null)
		return 3;
	return number.toString().length;
}
function decimalAdjust(type, value, exp) {
	// If the exp is undefined or zero...
	if (typeof exp === 'undefined' || +exp === 0) {
		return Math[type](value);
	}
	value = +value;
	exp = +exp;
	// If the value is not a number or the exp is not an integer...
	if (isNaN(value) || !(typeof exp === 'number' && exp % 1 === 0)) {
		return NaN;
	}
	// Shift
	value = value.toString().split('e');
	value = Math[type](+(value[0] + 'e' + (value[1] ? (+value[1] - exp) : -exp)));
	// Shift back
	value = value.toString().split('e');
	return +(value[0] + 'e' + (value[1] ? (+value[1] + exp) : exp));
}
let transformationSI = {
	Y: Math.pow(10, 24),
	Z: Math.pow(10, 21),
	E: Math.pow(10, 18),
	P: Math.pow(10, 15),
	T: Math.pow(10, 12),
	G: Math.pow(10, 9),
	M: Math.pow(10, 6),
	k: Math.pow(10, 3),
	h: Math.pow(10, 2),
	da: Math.pow(10, 1),
	d: Math.pow(10, -1),
	c: Math.pow(10, -2),
	m: Math.pow(10, -3),
	μ: Math.pow(10, -6),
	n: Math.pow(10, -9),
	p: Math.pow(10, -12),
	f: Math.pow(10, -15),
	a: Math.pow(10, -18),
	z: Math.pow(10, -21),
	y: Math.pow(10, -24),
	"0": 0
}
function reverseSI(s) {
	let returnValue;
	Object.keys(transformationSI).some(function(k) {
		if (s[s.length - 1].indexOf(k) >= 0) {
			returnValue = parseFloat(s.split(k)[0]) * transformationSI[k];
			return true;
		}
	})
	if (returnValue == undefined) {
		if (language == "en") {
			returnValue = "n/a";
		}
		else {
			returnValue = "s.o.";
		}
	}
	else if (s == 0) {
		returnValue = 0;
	}
	return returnValue;
}
function getCircleRadius(numberLength, pruid) {
	let canadaAdd = 2
	if (pruid && pruid == "1") {
		canadaAdd = 6;
	}

	if (numberLength > 8) {
		return 36 + canadaAdd;
	}
	else if (numberLength > 7) {
		return 34 + canadaAdd;
	}
	else if (numberLength > 6) {
		return 32 + canadaAdd;
	}
	else if (numberLength > 5) {
		return 28 + canadaAdd;
	}
	else if (numberLength > 4) {
		return 26 + canadaAdd;
	}
	else {
		return 24 + canadaAdd;
	}
}
Math.ceil10 = function(value, exp) {
	return decimalAdjust('ceil', value, exp);
};
function wrap(text, width) {
	text.each(function() {
		const text = d3.select(this);
		let words = text.text().split(/\s+/).reverse();
		let word;
		let line = [];
		let lineNumber = 0;
		let lineHeight = 1.1;
		let x = text.attr("x");
		let y = text.attr("y");
		let dy = 0;
		let tspan = text.text(null)
			.append("tspan")
			.attr("x", x)
			.attr("y", y)
			.attr("dy", dy + "em");
		while (word = words.pop()) {
			line.push(word);
			tspan.text(line.join(" "));
			if (tspan.node().getComputedTextLength() > width) {
				line.pop();
				tspan.text(line.join(" "));
				line = [word];
				tspan = text.append("tspan")
					.attr("x", x)
					.attr("y", y)
					.attr("dy", ++lineNumber * +lineHeight + dy + "em")
					.text(word);
			}
		}
	});
}
function getLength(number) {
	return number.toString().length;
}
function generateTxt(number, numPercent, decimal, type, pruid) {
	if (number[0] == "<" || number[0] == ">" || number[0] == "≥") {
		if (numPercent == "prop" || numPercent == "proptotal") {
			if (language == "en") {
				return number + "%";
			}
			else {
				return number + " %";
			}
		}
		return number;
		// if(number=="<5"){
		// 	return "<5";
		// }else if(number=="<0.1"){
		// 	return "<0.1";
	}
	else if ((number != "0") && (isNaN(+number) || (number == "") || (number == "-"))
		//|| (statusType == "tests_deployed" && pruid == "99")
	) {
		if (language == "en") {
			if (type == "long") {
				return "not available";
			}
			else {
				return "n/a";
			}
		}
		else {
			if (type == "long") {
				return "sans objet";
			}
			else {
				return "s.o.";
			}
		}
	}
	let numberFormatted
	if (numPercent == "num" || numPercent == "numtotal") {
		if (type == "si") {
			if (number >= 100000 && number < 1000000 || number >= 100000000 && number < 1000000000) {
				let siFormat = d3.format(".3s");
				numberFormatted = siFormat(number);
			}
			else if (number == 0) {
				let siFormat = d3.format(".0s");
				numberFormatted = siFormat(number);
			}
			else {
				let siFormat = d3.format(".2s");
				numberFormatted = siFormat(number);
			}
		}
		else if (type == "textSI") {
			if (number >= 100000 && number < 1000000 || number >= 100000000 && number < 1000000000) {
				let siFormat = d3.format(".3s");
				if (language == "en") {
					numberFormatted = siFormat(number).replace("M", " million");
				}
				else {
					numberFormatted = siFormat(number).replace("M", " millions");
				}
			}
			else if (number >= 1000000000) {
				let siFormat = d3.format(".2s");
				if (language == "en") {
					numberFormatted = siFormat(number).replace("B", " billion");
				}
				else {
					numberFormatted = siFormat(number).replace("B", " milliards");
				}
			}
		}
		else {
			if (language == "en") {
				numberFormatted = numberFormat(number);
			}
			else {
				numberFormatted = (numberFormat(number)).replace(",", " ");
			}
		}
	}
	else {
		if (language == "en") {
			if (number == 0) {
				numberFormatted = (numberFormat(number)) + "%";
			}
			else {
				if (!isNaN(decimal)) {
					numberFormatted = (d3.format(",." + decimal + "f")(number)) + "%";
				}
				else {
					numberFormatted = (percentFormat(number)) + "%";
				}
			}
		}
		else {
			if (number == 0) {
				numberFormatted = (numberFormat(number)) + " %";
			}
			else {
				if (!isNaN(decimal)) {
					numberFormatted = (d3.format(",." + decimal + "f")(number).replace(".", ",")) + " %";
				}
				else {
					numberFormatted = ((percentFormat(number)).replace(".", ",")) + " %";
				}
			}
		}
	}
	return numberFormatted;
}
function isInteger(num) {
	return (num ^ 0) === num;
}
function deltaDate(input, days, months, years) {
	return new Date(
		input.getFullYear() + years,
		input.getMonth() + months,
		Math.min(
			input.getDate() + days,
			new Date(input.getFullYear() + years, input.getMonth() + months + 1, 0).getDate()
		)
	);
}
function formatDateShort(date) {
	// Format dates appropriately (year-month-day)

    let dateDate = new Date(date)

    let day = dateDate.getDate();
    if (day < 10) {
        day = "0" + day
    }
    let month = dateDate.getMonth() + 1;
    if (month < 10) {
        month = "0" + month
    }
    let year = dateDate.getFullYear();

    // console.log(`${year}-${month}-${day}`)

    return `${year}-${month}-${day}`;
}
function getPRUIDArticleText(PRUID, statusType) {
	if (language == "en") {
		return "In "
	}
	else {
		if (PRUID == 10) {
			return "À ";
		}
		else if (PRUID == 11) {
			return "À l'";
		}
		else if ((PRUID == 12) || (PRUID == 35) || (PRUID == 47) || (PRUID == 48) || (PRUID == 59)) {
			return "En ";
		}
		else if ((PRUID == 13) || (PRUID == 24) || (PRUID == 46) || (PRUID == 60) || (PRUID == 62)) {
			return "Au ";
		}
		else if (PRUID == 61) {
			return "Aux ";
		}
		return "Au ";

	}
}
function pruid2prov(pruid) {
	var pruid2provLookup = {
		59: "British Columbia",
		48: "Alberta",
		47: "Saskatchewan",
		46: "Manitoba",
		35: "Ontario",
		24: "Quebec",
		10: "Newfoundland and Labrador",
		13: "New Brunswick",
		12: "Nova Scotia",
		11: "Prince Edward Island",
		61: "Northwest Territories",
		62: "Nunavut",
		60: "Yukon",
		99: "Workplaces, community groups and non-profit organizations",
		1: "Canada"
	}
	var pruid2provLookupFr = {
		59: "Colombie-Britannique",
		48: "Alberta",
		47: "Saskatchewan",
		46: "Manitoba",
		35: "Ontario",
		24: "Québec",
		10: "Terre-Neuve et Labrador",
		13: "Nouveau-Brunswick",
		12: "Nouvelle-Écosse",
		11: "Île-du-Prince-Édouard",
		61: "Territoires du Nord-Ouest",
		62: "Nunavut",
		60: "Yukon",
		99: "Lieux de travail, groupes communautaires et organismes sans but lucratif",
		1: "Canada"
	}

	if (language == "en") {
		return pruid2provLookup[pruid];
	}
	else {
		return pruid2provLookupFr[pruid];
	}
}
function pruid2provArticleFrench(pruid) {
	var pruid2provLookup = {
		59: "British Columbia",
		48: "Alberta",
		47: "Saskatchewan",
		46: "Manitoba",
		35: "Ontario",
		24: "Quebec",
		10: "Newfoundland and Labrador",
		13: "New Brunswick",
		12: "Nova Scotia",
		11: "Prince Edward Island",
		61: "Northwest Territories",
		62: "Nunavut",
		60: "Yukon",
		99: "Workplaces, community groups and non-profit organizations",
		1: "Canada"
	}
	var pruid2provLookupFr = {
		59: "en Colombie-Britannique",
		48: "en Alberta",
		47: "en Saskatchewan",
		46: "au Manitoba",
		35: "en Ontario",
		24: "au Québec",
		10: "à Terre-Neuve et Labrador",
		13: "au Nouveau-Brunswick",
		12: "en Nouvelle-Écosse",
		11: "à Île-du-Prince-Édouard",
		61: "aux Territoires du Nord-Ouest",
		62: "au Nunavut",
		60: "au Yukon",
		99: "dans les Lieux de travail, groupes communautaires et organismes sans but lucratif",
		1: "au Canada"
	}

	if (language == "en") {
		return pruid2provLookup[pruid];
	}
	else {
		return pruid2provLookupFr[pruid];
	}
}
function pruid2prov2abrv(pruid) {
	var pruid2prov2abrvLookup = {
		59: "B.C.",
		48: "Alta.",
		47: "Sask.",
		46: "Man.",
		35: "Ont.",
		24: "Que.",
		13: "N.B.",
		12: "N.S.",
		11: "P.E.I.",
		10: "N.L.",
		60: "Y.T.",
		61: "N.W.T.",
		62: "Nvt.",
		1: "Canada"
	}
	var pruid2prov2abrvLookupFr = {
		59: "C.-B.",
		48: "Alb.",
		47: "Sask.",
		46: "Man.",
		35: "Ont.",
		24: "Qc",
		13: "N.-B.",
		12: "N.-É.",
		11: "Î.-P.-É.",
		10: "T.-N.-L.",
		60: "Yn",
		61: "T.N.-O.",
		62: "Nt",
		1: "Canada"
	}

	if (language == "en") {
		return pruid2prov2abrvLookup[pruid];
	}
	else {
		return pruid2prov2abrvLookupFr[pruid];
	}
}
function prov2pruid(prov) {
	var prov2pruidLookup = {
		"British Columbia": 59,
		"BC": 59,
		"Alberta": 48,
		"Saskatchewan": 47,
		"SK": 47,
		"Manitoba": 46,
		"Ontario": 35,
		"Quebec": 24,
		"NL": 10,
		"New Brunswick": 13,
		"Nova Scotia": 12,
		"Prince Edward Island": 11,
		"PEI": 11,
		"Newfoundland and Labrador": 10,
		"Newfoundland": 10,
		"Northwest Territories": 61,
		"NWT": 61,
		"Nunavut": 62,
		"Yukon": 60,
		"Workplaces, community groupsand non-profit organizations": 99,
		"Canada": 1
	}
	return prov2pruidLookup[prov];
}
function lookup(short,lang) {
	let shortLookup = {
		"High": "High",
		"Medium": "Moderate",
		"Moderate": "Moderate",
		"Low": "Low",
		"Non-detect": "Not detected",
		"No detection": "Not detected",
		"Not detected": "Not detected",
		"NA": "NA",
		"NA1": "NA<sup>1</sup>",
		"NA2": "NA<sup>2</sup>",
		"na2": "not available<sup>2</sup>",
		"Not available": "NA",
		"high": "high",
		"moderate": "moderate",
		"medium": "moderate",
		"low": "low",
		"non-detect": "not detected",
		"new-site": "not available",
		"not available": "not available",
	}
	let shortLookupFR = {
		"High": "Élevé",
		"Medium": "Modéré",
		"Moderate": "Modéré",
		"Low": "Faible",
		"Non-detect": "Indétectable",
		"No detection": "Indétectable",
		"Not detected": "Indétectable",
		"NA": "S.O.",
		"NA1": "S.O.<sup>1</sup>",
		"NA2": "S.O.<sup>2</sup>",
		"na2": "sans objet<sup>2</sup2>",
		"Not available": "S.O.",
		"high": "élevé",
		"moderate": "modéré",
		"medium": "modéré",
		"low": "faible",
		"non-detect": "indétectable",
		"new-site": "non disponible",
		"not available": "non disponible",
	}
	if (lang == "en" || language == "en") {
		return shortLookup[short];
	}
	else {
		return shortLookupFR[short];
	}
}
function lookupVirus(short) {
	let shortLookup = {
		"covN2": "COVID-19",
		// "flu": "Influenza",
		"fluA": "Flu A",
		"fluB": "Flu B",
		"rsv": "RSV",
		"rsvA": "RSV A",
		"rsvB": "RSV B",
	}
	let shortLookupFR = {
		"covN2": "la COVID-19",
		// "flu": "Influenza",
		"fluA": "la grippe A",
		"fluB": "la grippe B",
		"rsv": "le VRS"
	}
	if (language == "en") {
		return shortLookup[short];
	}
	else {
		return shortLookupFR[short];
	}
}

var COLOR_SCALE = {
	"5": '#7a0177',
	"4": '#c51b8a',
	"3": '#f768a1',
	"2": '#fa9fb5',
	"1": '#fcc5c0',
	"NA": "lightgray"
};
//.replace("City of Charlottetown and Town of Stratford","Charlottetown")
const removeAccents = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
var alphaSortOrder = "asc";
var trendSortOrder = "asc";
var N2SortOrder = "desc";
var measureId = d3.select("#map_dropdown").property("value")
if (!measureId) {
	measureId = "covN2";
}
var perRow = "1"
var perRowClass = "col-xs-12"
var perRowWidth;

//1. Load initial data via API
const dbName = "wastewater";
let queryBase_trend = `SELECT * FROM wastewater_trend WHERE Location NOT IN ("Cape Breton Regional Municipality","Brandon","Pasqua","Battery Point","Bridgewater","Central Colchester","Colchester","Dominion-Bridgeport","Trenton","Yarmouth","Alberton","Montague","Souris","Summerside","Canora","Île-à-la-Crosse","Lumsden","Melville","Unity","Watrous","Haines Junction", "Calgary Fish Creek", "Calgary Pine Creek", "Vancouver Lions Gate", "Vancouver Lulu Island", "Vancouver Northwest Langley", "Victoria", "Winnipeg West End", "Halifax Dartmouth", "Halifax Millcove", "Sudbury", "Toronto Highland Creek", "Toronto North Toronto")`;
// let default_select_map = ' WHERE'; //WHERE measureid = "covN2"
var trendData, smallMultiples, trendDataSM, historicalTrendData;
async function getData_map(query_trend, mapUpdate, mapVirus) {
	//map data
	//console.log("attempting to get data for", query_trend);
	trendData = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=${query_trend}`);
	let map_sites = await d3.json('/src/json/wastewater/siteLoc1.json');
	let map_geo = await d3.json('/src/json/Can_PR2016.json')
	
	//Latest overall date for all the data
	let latestDateOverall = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*%20%20FROM%20wastewater_aggregate%20ORDER%20BY%20weekstart%20DESC%20LIMIT%201`);
	cleanUp(latestDateOverall[0].weekstart);
	
	//Latest data row for all sites (latest date for each site) needed to show the latest date in the map table
	let latestDates = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*,max(weekstart)%20%20FROM%20wastewater_aggregate%20WHERE%20measureid%20=%20%22${mapVirus}%22%20GROUP%20BY%20Location%20ORDER%20BY%20Location`); //AND%20site%20!=%20%22%22%20
	const latestDatesByLocation = d3.group(latestDates,item => item.Location);
	
	//Get latest data for Canada 
	let latestDataCanada = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*%20FROM%20wastewater_trend%20WHERE%20Location%20=%20%22Canada%22%20GROUP%20BY%20measureid%20`); //AND%20site%20!=%20%22%22%20
	const latestDataCanadaByVirus = d3.group(latestDataCanada,item => item.measureid);
	if(mapUpdate == 0){
		buildKeyUpdateBubbles(latestDataCanadaByVirus);
	}
	
	//Population coverages for all PTs
	const dataPopulationCoverages = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*,max(weekstart)%20%20FROM%20wastewater_aggregate%20WHERE%20measureid%20=%20"${mapVirus}"%20AND%20city%20=%20%22%22%20GROUP%20BY%20Location%20ORDER%20BY%20Location`);
	// const dataPopulationCoverages = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*%20%20FROM%20wastewater_aggregate%20WHERE%20populationcoverage%20!=%20%22%22%20AND%20EpiYear%20=%202024%20AND%20EpiWeek%20=%2019%20AND%20measureid%20=%20%22${mapVirus}%22%20AND%20city%20=%20%22%22`);
	const dataPopulationCoveragesPRUID = d3.group(dataPopulationCoverages, d => d.pruid == "" ? d.pruid : parseInt(d.pruid));
	
	// let latestDatesByPRUID = await d3.json(`https://health-infobase.canada.ca/api/${dbName}/query?q=SELECT%20*%20%20FROM%20wastewater_aggregate%20ORDER%20BY%20weekstart%20DESC%20LIMIT%201`);
	// cleanUp(latestDate[0].weekstart);
	
	buildMapModular(map_geo, map_sites, trendData, mapUpdate, mapVirus, dataPopulationCoveragesPRUID,latestDatesByLocation);
	if(mapUpdate == 0){
		buildMapTable(trendData,latestDatesByLocation);
	}
	getNumberSites();
	
	//interaction
	//update the map on dropdown change
	d3.select("#map_dropdown").on("change", function() {
		//console.log("map dropdown option changed", d3.select(this).property("value"))
		let query = queryBase_trend + ' AND measureid = "' + d3.select(this).property("value") + '"';
		getData_map(query, 1, d3.select(this).property("value"));
		// getNumberSites();
	})
	d3.selectAll(".anchor,.innerBox2").on("click", function() {
		let clickedVal = d3.select(this).attr("data-value");
		d3.select("#map_dropdown").property("value", clickedVal)
		d3.select("#map_dropdown").node().dispatchEvent(new Event("change"));
		//dispatch event for small multiples and change small multiples dropdown
		d3.select("#virusDropDown").property("value", clickedVal)
		d3.select("#virusDropDown").node().dispatchEvent(new Event("change"));
	})
	//now get small multiples
	// getData_smallMultiples(default_select_smallMultiples,default_select_smallMultiples_trend, false);
	
}

//defaults
let query = queryBase_trend;
getData_map(query, 0, d3.select("#map_dropdown").property("value"));

function getNumberSites(){
	let pruid = 1
	let trendDataSites = trendData.filter(function(d) {
		if (pruid == 1) {
			//sentence fragment for Canada only
			//representing 49.58% of the Canadian population
			// d3.select(".txtCanadaFragment").classed("hide", false);
			return d.pruid != pruid;
		}
		// d3.select(".txtCanadaFragment").classed("hide", true);
		return d.pruid == pruid;
	})
	.filter(d => d.grouping == "Site")
	
	const trendDataByLocationVirusSites = d3.group(trendDataSites,item => item.Location, item => item.measureid);

	d3.selectAll(".txtnumSitesAll").html(trendDataByLocationVirusSites.size);
}

d3.select('#trendGraph-wrapper').append("svg").attr("id","trendGraph-container");

var allYears,allDays,nestedData_region_site_season,nestedData_region_site_year,nestedData_region_site_fraction_date, nestedData_fraction_date_region_site_epi, nestedData_fraction_date_region_site_dates, nestedData_region_site_fraction_date_entries, nestedData_region_site_pruid, wastewater_dates_array, wastewater_epidates_array, measureid_array, MASTERnestedData_region_site_fraction_date, nestedPT_region_site, nestedPT_region_site_map, nestedRegion_site;
var isComparingYears = false;

function regionLookup(region, isSite) {
	let regionFrench = {
		"British Columbia":"Colombie Britannique",
		"Quebec":"Québec",
		"New Brunswick":"Nouveau Brunswick",
		"Nova Scotia":"Nouvelle-Écosse",
		"Prince Edward Island":"Île-du-Prince-Édouard",
		"Newfoundland and Labrador":"Terre-Neuve-et-Labrador",
		"Vancouver": "Vancouver",
		"Edmonton": "Edmonton",
		"Regina": "Regina",
		"Winnipeg": "Winnipeg",
		"Brandon": "Brandon",
		"Toronto": "Toronto",
		"Montreal": "Montréal",
		"Halifax": "Halifax",
		"City of Charlottetown and Town of Stratford": "Villes de Charlottetown et de Stratford",
		"Summerside": "Summerside",
		"St. John's": "St. John's",
		"Saskatoon": "Saskatoon",
		"Prince Albert": "Prince Albert",
		"North Battleford": "North Battleford",
		"Toronto": "Toronto",
		"Edmonton": "Edmonton",
		"Halifax": "Halifax",
		"Montreal": "Montréal",
		"Vancouver": "Vancouver",
		"Winnipeg": "Winnipeg",
		"PEI": "Île-du-Prince-Édouard",
		"Regina": "Regina",
		"Newfoundland": "Terre-Neuve-et-Labrador",
		"Moncton": "Moncton",
		"Haines Junction": "Haines Junction",
		"Alberton": "Alberton",
		"Montague": "Montague",
		"Souris": "Souris",
		"Fredericton": "Fredericton",
		"Trenton": "Trenton",
		"Bridgewater": "Bridgewater",
		"Battery Point": "Battery Point",
		"Dominion-Bridgeport": "Dominion-Bridgeport",
		"Bathurst": "Bathurst",
		"Campbellton": "Campbellton",
		"Miramichi": "Miramichi",
		"Saint John": "Saint John",
		"Edmundston": "Edmundston",
		"Yarmouth": "Yarmouth",
		"Central Colchester": "Central Colchester",
		"Assiniboia": "Assiniboia",
		"Battleford": "Battleford",
		"Birch Hills": "Birch Hills",
		"Canora": "Canora",
		"Estevan": "Estevan",
		"Île-à-la-Crosse": "Île-à-la-Crosse",
		"La Ronge": "La Ronge",
		"Lumsden": "Lumsden",
		"Maple Creek": "Maple Creek",
		"Meadow Lake": "Meadow Lake",
		"Melville": "Melville",
		"Moose Jaw": "Moose Jaw",
		"Pasqua": "Pasqua",
		"Southey": "Southey",
		"Swift Current": "Swift Current",
		"Unity": "Unity",
		"Weyburn": "Weyburn",
		"Yorkton": "Yorkton",
		"Watrous": "Watrous"
	}

	if (isNaN(Number(region))) {
		if (isSite) {
			if (language == "fr") {
				if (region?.indexOf("Montreal") > -1) {
					//console.log("I'm about to output region.replace('Montreal', 'Montréal').replace('North', 'Nord').replace('South', 'Sud');",region.replace("Montreal", "Montréal").replace("North", "Nord").replace("South", "Sud"))
					return region.replace("Montreal", "Montréal").replace("North", "Nord").replace("South", "Sud");
				}
				else if (region?.indexOf("City of Charlottetown and Town of Stratford") > -1) {
					//console.log("I'm about to output region.replace('City of Charlottetown & Town of Stratford', 'Villes de Charlottetown et de Stratford')",region.replace("City of Charlottetown & Town of Stratford", "Villes de Charlottetown et de Stratford"))
					return region.replace("City of Charlottetown and Town of Stratford", "Villes de Charlottetown et de Stratford");
				}
				else {
					//console.log("I'm about to output region 1",region)
					return !regionFrench[region] ? region : regionFrench[region];
				}
			}
			//console.log("I'm about to output region 2",region)
			return region;
		}
		else {
			if (language == "en") {
				//console.log("I'm about to output region 3",region)
				return region;
			}
			else {
				//console.log("I'm about to output regionFrench[region] 1",regionEnglish[region])
				return !regionFrench[region] ? pruid2prov(prov2pruid(region)) : regionFrench[region];
			}
		}
	}
	else {
		if (language == "en") {
			//console.log("I'm about to output regionEnglish[region]",regionEnglish[region])
			return region;
		}
		else {
			//console.log("I'm about to output regionFrench[region] 2",regionEnglish[region])
			return !regionFrench[region] ? region : regionFrench[region];
		}
	}
}

let saskHASites = ["North Battleford", "Prince Albert", "Saskatoon"]
let vitaliteSites = ["Saint John", "Edmundston"]

let regions_obj = {
	"1": "Vancouver",
	"2": "Edmonton",
	"3": "Regina",
	"4": "Winnipeg",
	"5": "Brandon",
	"6": "Toronto",
	"7": "Montreal",
	"8": "Halifax",
	"9": "City of Charlottetown and Town of Stratford",
	"10": "Summerside",
	"11": "St. John's",
	"12": "Saskatoon",
	"13": "Prince Albert",
	"14": "North Battleford",
	"15": "Moncton",
	"16": "Haines Junction",
	"17": "Alberton",
	"18": "Montague",
	"19": "Souris",
	"20": "Fredericton",
	"21": "Trenton",
	"22": "Bridgewater",
	"23": "Battery Point",
	"24": "Dominion-Bridgeport",
	"25": "Bathurst",
	"26": "Campbellton",
	"27": "Miramichi",
	"28": "Saint John",
	"29": "Edmundston",
	"30": "Yarmouth",
	"31": "Central Colchester",
	"32": "Assiniboia",
	"33": "Battleford",
	"34": "Birch Hills",
	"35": "Canora",
	"36": "Estevan",
	"37": "Île-à-la-Crosse",
	"38": "La Ronge",
	"39": "Lumsden",
	"40": "Maple Creek",
	"41": "Meadow Lake",
	"42": "Melvile",
	"43": "Moose Jaw",
	"44": "Pasqua",
	"45": "Southey",
	"46": "Swift Current",
	"47": "Unity",
	"49": "Weyburn",
	"50": "Yorkton",
	"51": "Watrous"
}
let live_regions = ["Toronto", "Edmonton", "Halifax", "Montreal", "Vancouver", "Winnipeg", "PEI", "Regina", "Newfoundland and Labrador", "Newfoundland", "Moncton", "Haines Junction", "Alberton", "Montague", "Souris", "Fredericton", "Trenton", "Bridgewater", "Battery Point", "Dominion-Bridgeport", "Bathurst", "Campbellton", "Miramichi", "Saint John", "Edmundston", "Yarmouth", "Central Colchester", "Assiniboia", "Battleford", "Birch Hills", "Canora", "Estevan", "Ile A La Cross", "La Ronge", "Lumsden", "Maple Creek", "Meadow Lake", "Melvile", "Moose Jaw", "Pasqua", "Southey", "Swift Current", "Unity", "Weyburn", "Yorkton", "Watrous"];

function cleanUp(date) {
	const dateT = date;
	d3.selectAll(".updateDate").text(function() {
		return formatTimeLong(parseTime(dateT))
	})
}

function addInteraction() {
	$(".anchor").on("click", function(event) {
		let selectedTrend = d3.select(this).attr("data-trend");
	})
}

$(document).ready(function() {

	$(document).on("wb-ready.wb", function(event) {
		$("#linkTable th.sorting_asc").removeClass("sorting");
		$("#linkTable").on('click', 'th', function() {
			let tableID = $(this).parent().parent().parent().attr("id");
			$("#" + tableID + " th").addClass("sorting")
			$(this).removeClass("sorting")
		});
	});

})

function getKeyByValue(object, value) {
	return Object.keys(object).find(key => object[key] === value);
}

let trendTableTextDesc = d3.selectAll("#trendTableDivTextDesc")
	.append("table")
	.attr("id", "trendTableMap")
	.attr("class", "table table-hover table-striped");

var mapDropdown = document.getElementById("map_dropdown");
var mapTitle = d3.select("#mapTitle");
trendTableTextDesc.append("caption").text(language == "en" ? "Figure 1. Current wastewater respiratory virus levels in Canada" : "Figure 1. Niveaux actuels d'activité virale des eaux usées au Canada").style("text-align","left"); //+ mapDropdown.options[mapDropdown.selectedIndex].text + " " + mapTitle.text().split("\n")[mapTitle.text().split("\n").length - 1].trim()
	
trendTableTextDesc.append("thead").append("tr")
	// .attr("class","hide")
	.html(function() {
		if (language == "en") {
			return "<th style='min-width:125px;max-width:145px'>Site<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='covN2'>COVID-19 activity level<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='fluA'>Flu A activity level<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='fluB'>Flu B activity level<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='rsv'>RSV activity level<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader'>Last week sampled<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"; //<th style='text-align:center'>Trend</th>
		}
		else {
			return "<th>Site<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='covN2'>Niveau d'activité de COVID-19<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='fluA'>Niveau d'activité de l'influenza A<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='fluB'>Niveau d'activité de l'influenza B<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader' data-id='rsv'>Niveau d'activité du VRS <span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"+
			"<th style='text-align: center; text-wrap: balance;' class='dataHeader'>Semaine de la dernière écantillon<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"; //<th style='text-align:center;'>Tendance</th>
		}
	});
	
let trendTableTextDescBody = trendTableTextDesc.append("tbody");

let trendTable = d3.selectAll("#trendTableDiv")
	.append("table")
	.attr("id", "trendTable")
	.attr("class", "table table-hover table-striped");
	
trendTable.append("thead").append("tr")
	// .attr("class","hide")
	.html(function() {
		if (language == "en") {
			return "<th style='min-width:125px;'>Site<span class='sorting-cnt'><span class='sorting-icons'></span></span></th><th style='text-align:left'>Wastewater activity level<span class='sorting-cnt'><span class='sorting-icons'></span></span></th><th style='text-align:left'>Last week sampled<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"; //<th style='text-align:center'>Trend</th>
		}
		else {
			return "<th>Site<span class='sorting-cnt'><span class='sorting-icons'></span></span></th><th style='text-align:left;width=auto!important;'>Niveau d'activité des eaux usées<span class='sorting-cnt'><span class='sorting-icons'></span></span></th><th style='text-align:left'>Dernière semaine échantillonée<span class='sorting-cnt'><span class='sorting-icons'></span></span></th>"; //<th style='text-align:center;'>Tendance</th>
		}
	});
	
let trendTableBody = trendTable.append("tbody");

let map = new Map();

async function buildMapTable(trendData,latestDatesByLocation) {
	const trendDataSortOrder = [1, 59, 48, 47, 46, 35, 24, 13, 12, 11, 10, 60, 61, 62];
	const groupings = {
		"Canada": 1,
		"Province": 2,
		"City": 3,
		"Site": 4
	};
	trendData.sort((a, b) => {
		// Province order
		const provinceOrderA = trendDataSortOrder.indexOf(a.pruid);
		const provinceOrderB = trendDataSortOrder.indexOf(b.pruid);
		if (provinceOrderA !== provinceOrderB) {
			return provinceOrderA - provinceOrderB;
		}

		// Get city names for both (for cities, it's their own name; for sites, use their city property)
		const cityA = a.grouping === "City" ? a.Location : (a.city || "");
		const cityB = b.grouping === "City" ? b.Location : (b.city || "");
		const cityCompare = cityA.localeCompare(cityB);
		if (cityCompare !== 0) {
			return cityCompare;
		}

		// If same city, city row comes before its sites
		if (a.grouping === "City" && b.grouping === "Site") {
			return -1;
		}
		if (a.grouping === "Site" && b.grouping === "City") {
			return 1;
		}

		// If both are sites in the same city, sort by site name
		if (a.grouping === "Site" && b.grouping === "Site") {
			return a.Location.localeCompare(b.Location);
		}

		// Otherwise, maintain grouping hierarchy
		return groupings[a.grouping] - groupings[b.grouping];
	});
	// trendData.sort((a,b) => { 
	// 	return (trendDataSortOrder.indexOf(a.pruid) - trendDataSortOrder.indexOf(b.pruid)) || (groupings[a.grouping] - groupings[b.grouping]);
	// 	if(a.region === "National" && b.region === "National"){
	// 		return trendDataSortOrder.indexOf(prov2pruid(a.Location)) - trendDataSortOrder.indexOf(prov2pruid(b.Location));
	// 	}else if((a.region === "National" && b.region !== "National") || (b.region === "National" && a.region !== "National")){
	// 		return trendDataSortOrder.indexOf(prov2pruid(a.Location)) - (trendDataSortOrder.indexOf(b.pruid) + 0.1);
	// 	}else{
	// 		return trendDataSortOrder.indexOf(a.pruid) - trendDataSortOrder.indexOf(b.pruid);
	// 	}
	// })
	
	const trendDataMeasure = d3.group(trendData, d => d.measureid);
	const trendDataMeasureSites = d3.group(trendData, d => d.measureid, d => d.Location);
	
	const virusOption = Array.from(trendDataMeasure.keys());
	let trendTableTextDescRow = trendTableTextDescBody.selectAll(".trendTableTextDescRow")
		.data(trendDataMeasure.get(virusOption[0]))
		.enter()
		.append("tr")
		.attr("class", "trendTableTextDescRow")
		
	var mapDropdown = document.getElementById("map_dropdown");
	var mapTitle = d3.select("#mapTitle");
	// d3.selectAll("#trendTableDivTextDesc caption").text(mapTitle.text().slice(0,mapTitle.text().indexOf("\n")) + mapDropdown.options[mapDropdown.selectedIndex].text + " " + mapTitle.text().split("\n")[mapTitle.text().split("\n").length - 1].trim());
	
	trendTableTextDescRow.append("td")
		.attr('class', 'spaceAsBold')
		.attr('data-content', function(d) {
			return regionLookup(d.Location);
		})
		.html(function(d) {
			let tabSites = "";
			let isSiteCity = false;
			if(d.grouping === "Canada" || d.grouping === "Province"){
				d3.select(this).style("font-weight","bold");
			}else if(d.grouping.toLowerCase() == "city"){
				isSiteCity = true; 
				tabSites = '';
				d3.select(this).style("padding-left","25px");
			}else{
				isSiteCity = true; 
				tabSites = '';
				
				if(d.Location == d.city) {
					d3.select(this).style("padding-left","25px");
				}else{
					d3.select(this).style("padding-left","50px");
				}
			}
			
			return tabSites + regionLookup(d.Location,isSiteCity);
		})
		
	// let virusName = d3.select("#map_dropdown").property("value");
	const virusCount = d3.selectAll("#trendTableDivTextDesc .dataHeader").nodes().length - 1
	d3.selectAll("#trendTableDivTextDesc .dataHeader").nodes().forEach(function(d,i){
		if(i < virusCount){
			let virusName = d.getAttribute("data-id");
			trendTableTextDescRow.append("td")
				.attr('class', 'spaceAsBold')
				.attr('data-sort', function(d) {
					// if (d.Viral_Activity_Level == "New")
					// 	return language == "en" ? "New site" : "Nouveau site";
					// else
					// 	return lookup(d.Viral_Activity_Level);
					const nameLocation = d.Location;
					const dataNow = trendDataMeasureSites.get(virusName).get(nameLocation) ? lookup(trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level,"en") : 0;
					
					if (dataNow == "High")
						return 4;
					else if (dataNow == "Moderate")
						return 3;
					else if (dataNow == "Low")
						return 2;
					else if (dataNow == "Non-detect" || dataNow == "No detection" || dataNow == "Not detected")
						return 1;
					else
						return 0;
				})
				.style("text-align", "center")
				.html(function(d) {
					const nameLocation = d.Location;
					let latestLevelClassName;
					if(trendDataMeasureSites.get(virusName) && trendDataMeasureSites.get(virusName).get(nameLocation)){
						if (trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level == "High")
							latestLevelClassName = "high";
						else if (trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level == "Moderate")
							latestLevelClassName = "moderate";
						else if (trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level == "Low")
							latestLevelClassName = "low";
						else if (trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level == "Non-detect")
							latestLevelClassName = "nonDetect";
						else if (trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level.indexOf("NA") > -1)
							latestLevelClassName = "notAvailable";
						else 
							latestLevelClassName = "notAvailable";
					}
					
					const tempLang = language == "en" ? "en" : "fr";
					let dataNow = trendDataMeasureSites.get(virusName).get(nameLocation) ? lookup(trendDataMeasureSites.get(virusName).get(nameLocation)[0].Viral_Activity_Level,tempLang) : lookup("NA")
					return '<span class="badge badgeTable ' + virusName + ' ' + latestLevelClassName + '"><strong>' + dataNow + '</strong></span>';
				})
		}
	});
	
	trendTableTextDescRow.append("td")
		.attr('class', 'spaceAsBold')
		.attr('data-content', function(d) {
			const nameLocation = d.Location;
			const NAlang = language == "en" ? "NA" : "s.o.";
			return latestDatesByLocation.get(nameLocation) ? latestDatesByLocation.get(nameLocation)[0].weekstart : NAlang;
		})
		.html(function(d) {
			const nameLocation = d.Location;
			const NAlang = language == "en" ? "NA" : "s.o.";
			return latestDatesByLocation.get(nameLocation) ? latestDatesByLocation.get(nameLocation)[0].weekstart : NAlang;
		})

	if (language == "en") {
		$('#trendTableDivTextDesc table').DataTable({
			"columnDefs": [
				{ "width": "35%", "targets": 1 }
			],
			retrieve: true,
			searching: true,
			paging: true,
			info: true,
			pagingType: "numbers",
			pageLength: pageLength,
		    ordering: true,
		    order: []
		})
	}

	else {
		const response = await fetch('/src/data/covidLive/French.json'); // 4promises.push(d3.json('/src/data/covidLive/French.json')); // 4
		const responseData = await response.json();
		table = $('#trendTableMap').DataTable({
			"language": responseData,
			"lengthMenu": [ [5, 10, 25, 50, -1], [5, 10, 25, 50, "All"] ],
			pageLength: pageLength,
			"initComplete": function(settings, json) {
				$("#trendTableMap th.sorting_asc").removeClass("sorting");
			},
			"columnDefs": [
				{ "width": "35%", "targets": 1 }
			],
			order: [[0,'desc']],
			retrieve: true,
			searching: true,
			paging: true,
			info: true,
			pagingType: "numbers",
			// pageLength: pageLength,
			ordering: true,
			order: []
		}).page.len(pageLength).draw();
		
	}
	
	var sortingOnOff = true;
	d3.selectAll("#trendTableMap .sorting").on("click",function(d){
		d3.selectAll("#trendTableMap tr").select("td").style("padding","0px").style("font-weight","normal");
		sortingOnOff = false;
	})
	d3.selectAll("#trendTableDivTextDesc.dataTables_paginate").on("click",function(d){
		if(sortingOnOff == false){
			d3.selectAll("#trendTableMap tr").select("td").style("padding","0px").style("font-weight","normal");
		}
	})
}

function buildDescript(pruid,mapUpdate,popCovByPRUID,latestDatesByLocation,latestDateOverall) {
	let virusName = d3.select("#map_dropdown").property("value");
	if (pruid) {
		d3.select("#mapDescript").attr("data-current", parseInt(pruid));
	}
	else {
		pruid = d3.select("#mapDescript").attr("data-current");
	}
	
	/* const weekCutoffBuildDate = new Date(latestDateOverall)
	weekCutoffBuildDate.setDateweekCutoffBuildDate.getDate() - 21;
	const curr_date = weekCutoffBuildDate.getDate();
	const curr_month = weekCutoffBuildDate.getMonth();
	const curr_year = weekCutoffBuildDate.getFullYear();
	const weekCutoffDate = curr_year + "-" + curr_month + "-" + curr_date; */
	trendData.forEach(d => {
		d.pruid = d.pruid != "" ? parseInt(d.pruid) : d.pruid ;
    });
	let trendDataSites = trendData.filter(function(d) {
		if (pruid == 1) {
			//sentence fragment for Canada only
			//representing 49.58% of the Canadian population
			// d3.select(".txtCanadaFragment").classed("hide", false);
			return d.pruid != pruid;
		}
		// d3.select(".txtCanadaFragment").classed("hide", true);
		return d.pruid == pruid;
	})
	.filter(d => d.grouping == "Site")
	
	let trendDataPTsOnly = trendData.filter(function(d) {
		if (pruid == 1) {
			//sentence fragment for Canada only
			//representing 49.58% of the Canadian population
			// d3.select(".txtCanadaFragment").classed("hide", false);
			return d.pruid != pruid;
		}
		// d3.select(".txtCanadaFragment").classed("hide", true);
		return d.pruid == pruid;
	})
	.filter(d => d.grouping == "Province" || d.grouping == "Canada")
	
	const trendDataByLocationVirusSites = d3.group(trendDataSites,item => item.Location, item => item.measureid);
	const trendDataByVirusSites = d3.group(trendDataSites,item => item.measureid);
	const trendDataByVirusPTs = d3.group(trendDataPTsOnly,item => item.measureid);
	const trendDataByPRUIDVirusPTs = d3.group(trendDataPTsOnly,item => item.pruid, item => item.measureid);
	const trendDataByVirusLevelSites = d3.group(trendDataSites, item => item.measureid, item => item.Viral_Activity_Level);
	// const trendDataVirusLevel = d3.group(trendData, item => item.measureid, item => item.Viral_Activity_Level);
	// const trendDataVirusLevel = [...new Set(dataGraph.map(item => item.Disaggregation))];

	// if(mapUpdate == 0){
	// 	d3.selectAll(".txtnumSitesAll").html(trendDataByLocationVirusSites.size);
	// }
	d3.selectAll(".signalTableHS").style("display", "none");
	d3.selectAll(".trendTableHS").style("display", "");
	d3.selectAll(".trendTableRow").remove();
	
	$(document).ready(makeTable());
	async function makeTable() {

		if ($.fn.dataTable.isDataTable('#trendTable')) {
			$('#trendTable').DataTable().clear().destroy();
		}

		let trendTableRow = trendTableBody.selectAll(".trendTableRow")
			.data(trendDataByLocationVirusSites)
			.enter()
			.append("tr")
			.attr("class", "trendTableRow")
			// .attr("title",function(d){
			// 	const nameLocation = d[0];
			// 	let langTitle = language == "en" ? `"Last sample collected on ${latestDatesByLocation.get(removeAccents(nameLocation))[0].weekstart}"` : `"Dernière échantillon collectionnées le ${latestDatesByLocation.get(nameLocation)[0].weekstart}"`;
			// })

		trendTableRow.append("td")
			.attr('class', 'spaceAsBold')
			.attr('data-content', function(d) {
				return d[0];
			})
			.text(function(d) {
				// const nameLocation = d[0];
				// let langTitle = language == "en" ? `"Last sample collected on ${latestDatesByLocation.get(removeAccents(nameLocation))[0].weekstart}"` : `"Dernière échantillon collectionnées le ${latestDatesByLocation.get(nameLocation)[0].weekstart}"`;
				// d3.select(this).attr("title",langTitle)
				return d[0];
			})
			
		trendTableRow.append("td")
			.attr('class', 'spaceAsBold')
			.attr('data-sort', function(d) {
				if(d[1].get(virusName)){
					if (d[1].get(virusName)[0].Viral_Activity_Level == "High")
						return 3;
					else if (lookup(d[1].get(virusName)[0].Viral_Activity_Level,"en") == "Moderate")
						return 2;
					else if (d[1].get(virusName)[0].Viral_Activity_Level == "Low")
						return 1;
					else
						return 0;
				}else{
					return 0
				}
			})
			.style("text-align", "center")
			.html(function(d) {
				let latestLevelClassName;
				if(d[1].get(virusName)){
					if (d[1].get(virusName)[0]?.Viral_Activity_Level == "High")
						latestLevelClassName = "high";
					else if (lookup(d[1].get(virusName)[0]?.Viral_Activity_Level,"en") == "Moderate")
						latestLevelClassName = "moderate";
					else if (d[1].get(virusName)[0]?.Viral_Activity_Level == "Low")
						latestLevelClassName = "low";
					else if (d[1].get(virusName)[0]?.Viral_Activity_Level == "Non-detect")
						latestLevelClassName = "nonDetect";
					else if (d[1].get(virusName)[0]?.Viral_Activity_Level.indexOf("NA") > -1)
						latestLevelClassName = "notAvailable";
					else
						latestLevelClassName = "notAvailable";
				}else {
					latestLevelClassName = "notAvailable";
				}
					
				const tempLang = language == "en" ? "en" : "fr";
				
				let dataNow = d[1].get(virusName) ? lookup(d[1].get(virusName)[0].Viral_Activity_Level,tempLang) : lookup("NA");
				// const nameLocation = d[0];
				// let langTitle = language == "en" ? `"Last sample collected on ${latestDatesByLocation.get(removeAccents(nameLocation))[0].weekstart}"` : `"Dernière échantillon collectionnées le ${latestDatesByLocation.get(nameLocation)[0].weekstart}"`;
				// d3.select(this).attr("title",langTitle)
				// let langTitle = language == "en" ? `"Last sample collected on ${d[1].get(virusName)[0].weekstart}"` : `"Dernière échantillon collectionnées le ${d[1].get(virusName)[0].weekstart}"`;
			
				return '<span class="badge badgeTable ' + virusName + ' ' + latestLevelClassName + '"><strong>' + dataNow + '</strong></span>';
			})
	
		trendTableRow.append("td")
			.attr('class', 'spaceAsBold')
			.attr('data-content', function(d) {
				const nameLocation = d[0];
				const NAlang = language == "en" ? "NA" : "s.o.";
				/* const weekCutoff = parseTimelatestDateOverall */
				/* if(latestDatesByLocation.get(nameLocation)){
					if(latestDatesByLocation.get(nameLocation)[0].weekstart ){
						
					}else{
						latestDatesByLocation.get(nameLocation)[0].weekstart;
					}
				}else{
					return NAlang;
				} */
				return latestDatesByLocation.get(nameLocation) ? latestDatesByLocation.get(nameLocation)[0].weekstart : NAlang;
				/* return latestDatesByLocation.get(removeAccents(nameLocation)) ? latestDatesByLocation.get(removeAccents(nameLocation))[0].weekstart : NAlang; */
			})
			.html(function(d) {
				const nameLocation = d[0];
				const NAlang = language == "en" ? "NA" : "s.o.";
				return latestDatesByLocation.get(nameLocation) ? latestDatesByLocation.get(nameLocation)[0].weekstart : NAlang;
				/* return latestDatesByLocation.get(removeAccents(nameLocation)) ? latestDatesByLocation.get(removeAccents(nameLocation))[0].weekstart : NAlang; */
			})
			
		let pageInfoOption = true,
			pagingOption = true,
			searchOption = true;
		// if (trendDataByLocationVirusSites.length <= 7) {
		// 	pageInfoOption = false;
		// 	pagingOption = false;
		// 	searchOption = false;
		// }

		function tableRowMouseover(rowData, currentRow) {
			//highlight mouseover row, and set others to blank
			d3.select("#trendTableDiv").selectAll('.trendTableRow').style('background-color', null).style("color", null)
				.style("font-weight", null)
			d3.select(currentRow).style('background-color', '#0070ff').style("color", "white")
				.style("font-weight", "bold")

			//highlight related marker and remove other highlights
			let markers = d3.select("#mapSVG").select('.markerGroup').selectAll('.marker')
			markers.style('fill', null)
			let filteredMarkers = markers.filter(pointD => pointD.properties.Location == rowData[0])
			filteredMarkers.style('fill', '#0070ff') // set highlight colour
			filteredMarkers.raise()

			//scale the mapMarker
			let markerInvertedScale = map.currentZoomTransform() ? 1 / map.currentZoomTransform().k : 1
			let markerX = 14 * markerInvertedScale
			let markerY = 37 * markerInvertedScale

			// mapMarker
			// 	.attr("transform", `translate(${((projection([myPointData.coordinates[0], myPointData.coordinates[1]])[0]) - markerX)}, ${(projection([myPointData.coordinates[0], myPointData.coordinates[1]])[1] - markerY)}) scale(${markerInvertedScale})`)

			//move map marker
			d3.select(".mapMarker").attr("transform", `translate(${filteredMarkers.attr("cx") - markerX}, ${filteredMarkers.attr("cy") - markerY}) scale(${markerInvertedScale})`).raise()


		}
		
		if (language == "en") {
			$('#trendTable').DataTable({
				"columnDefs": [
					{ "width": "35%", "targets": 1 }
				],
				retrieve: true,
				searching: searchOption,
				paging: pagingOption,
				info: pageInfoOption,
				pagingType: "numbers",
				pageLength: pageLength,
    			ordering: true,
				"drawCallback": function(settings) {
					d3.select("#trendTableDiv").selectAll('.trendTableRow')
						.on('mouseover', function(e, rowD) {
							tableRowMouseover(rowD, this)
						})
				},
			    order: [[0,'asc']]
			})
		}

		else {
			const response = await fetch('/src/data/covidLive/French.json'); // 4promises.push(d3.json('/src/data/covidLive/French.json')); // 4
			const responseData = await response.json();
			$('#trendTable').DataTable({
				"columnDefs": [
					{ "width": "35%", "targets": 1 }
					],
				"language": responseData,
				"lengthMenu": [ [5, 10, 25, 50, -1], [5, 10, 25, 50, "All"] ],
				pageLength: pageLength,
				retrieve: true,
				searching: searchOption,
				paging: pagingOption,
				info: pageInfoOption,
				pagingType: "numbers",
				ordering: true,
				"drawCallback": function(settings) {
					d3.select("#trendTableDiv").selectAll('.trendTableRow')
						.on('mouseover', function(e, rowD) {
							tableRowMouseover(rowD, this)
						})
				},
				order: [[0,'asc']]
			}).page.len(pageLength).draw();
		}

		//grab all table rows and add hover functionality for map
		d3.select("#trendTableDiv").selectAll('.trendTableRow')
			.on('mouseover', function(e, rowD) {
				tableRowMouseover(rowD, this)
			})
			
	};
	
/* 	d3.select(".trendTablePEI").remove(); */
/* 	d3.select("#mapDescript").append("div").attr("class","trendTablePEI").style("display","none").append("p").html(function(d,i) {
		if(language == "en") {
			return "The inclusion of data from <strong>Prince Edward Island</strong> is currently paused. Following approval, data from Prince Edward Island will once again be included in the dashboard.";
		}else{
			return "L'inclusion des données de <strong>l'Île-du-Prince-Édouard</strong> est actuellement suspendue. Après approbation, les données de l'Île-du-Prince-Édouard seront à nouveau incluses dans le tableau de bord.";
		}
	})	 */
/* 	if(pruid == 11) {
		d3.select(".trendTablePEI").style("display","")
		d3.select(".trendTableHS").style("display","none")
	}else{ */
/* 		d3.select(".trendTablePEI").style("display","none")
		d3.select(".trendTableHS").style("display","")
	} */
	
	d3.selectAll(".txtptName").text(pruid2provArticleFrench(pruid));
/* 	if(pruid == 13) {
		d3.selectAll(".nbNoteMap").classed("hide",0);
	}else{
		d3.selectAll(".nbNoteMap").classed("hide",1);
	} */
	
	// Handle site count text based on language and number of sites
	if (language == "en") {
		if (trendDataByVirusSites.size > 0) {
			if (trendDataByVirusSites.get(virusName).length > 1) {
				d3.select(".fragStart").text("Of those sites, ");
				d3.selectAll(".fragNumber").style("display", "");
				d3.selectAll(".txtnumSites").html("<strong>" + trendDataByLocationVirusSites.size + "</strong>");
				d3.selectAll(".txtnumSitesMod1").text("s");
				d3.selectAll(".txtnumSitesMod2").text("");
			} else {
				d3.select(".fragStart").text("That site ");
				d3.selectAll(".fragNumber").style("display", "none");
				d3.selectAll(".txtnumSites").html("<strong>" + trendDataByLocationVirusSites.size + "</strong>");
				d3.selectAll(".txtnumSitesBold").style("display", "");
				d3.selectAll(".txtnumSitesMod1").text("");
				d3.selectAll(".txtnumSitesMod2").text("s");
			}
			d3.selectAll(".txtnumSitesMod3").style("display", "");
			d3.selectAll(".txtnumSitesMod0").text("");
		} else {
			d3.select(".fragStart").text("Of those sites, ");
			d3.selectAll(".fragNumber").style("display", "");
			d3.selectAll(".txtnumSites").html("No");
			d3.selectAll(".txtnumSitesBold").style("display", "none");
			d3.selectAll(".txtnumSitesMod1").text("s");
			d3.selectAll(".txtnumSitesMod0").text("currently");
			d3.selectAll(".txtnumSitesMod2").text("");
			d3.selectAll(".txtnumSitesMod3").style("display", "none");
		}
		d3.selectAll(".txtvirus").style("display", "");
	} else {
		// French language handling
		d3.selectAll(".articleFr").text(getPRUIDArticleText(pruid));
		if (trendDataByVirusSites.size > 0) {
			if (trendDataByVirusSites.get(virusName).length > 1) {
				d3.select(".fragStart").text("De ces sites, ");
				d3.selectAll(".fragNumber").style("display", "");
				d3.selectAll(".txtnumSites").html("<strong>" + trendDataByLocationVirusSites.size + "</strong>");
				d3.selectAll(".txtnumSitesMod1").text("s");
				d3.selectAll(".txtnumSitesMod2").text("");
			} else {
				d3.select(".fragStart").text("Ce site ");
				d3.selectAll(".fragNumber").style("display", "none");
				d3.selectAll(".txtnumSites").html("<strong>" + trendDataByLocationVirusSites.size + "</strong>");
				d3.selectAll(".txtnumSitesMod1").text("");
				d3.selectAll(".txtnumSitesMod2").text("s");
			}
			d3.selectAll(".txtnumSitesBold").style("display", "");
			d3.selectAll(".txtnumSitesMod3").style("display", "");
			d3.selectAll(".txtnumSitesMod0").text("");
		} else {
			d3.select(".fragStart").text("De ces sites, ");
			d3.selectAll(".fragNumber").style("display", "");
			d3.selectAll(".txtnumSites").html("Aucun");
			d3.selectAll(".txtnumSitesBold").style("display", "none");
			d3.selectAll(".txtnumSitesMod1").text("s");
			d3.selectAll(".txtnumSitesMod0").text("activement");
			d3.selectAll(".txtnumSitesMod2").text("");
			d3.selectAll(".txtnumSitesMod3").style("display", "none");
		}
		d3.selectAll(".txtvirus").style("display", "");
	}

	// Handle population coverage text
	const pruidConvert = pruid == 1 ? "" : parseInt(pruid);
	d3.selectAll(".txtCanadaFragmentVal").text(
		popCovByPRUID.get(pruidConvert) 
			? d3.format("0.1%")(popCovByPRUID.get(pruidConvert)[0].populationcoverage) 
			: d3.format("0.1%")(0)
	);
	
	// Set virus name and current level
	d3.selectAll(".txtvirus").text(lookupVirus(d3.select("#map_dropdown").property("value")));
	d3.selectAll(".currentLevelPT").html(
		trendDataByPRUIDVirusPTs.get(pruidConvert) 
			? lookup(trendDataByPRUIDVirusPTs.get(pruidConvert).get(virusName)[0].Viral_Activity_Level.toLowerCase()) 
			: lookup("new-site")
	);
	// if(mapUpdate){
	// 	d3.selectAll(".currentLevelPT").text(trendDataByPRUIDVirusPTs.get(pruidConvert) ? trendDataByPRUIDVirusPTs.get(pruidConvert).get(virusName)[0].Viral_Activity_Level.toLowerCase() : lookup("new-site"));
	// }
	if(trendDataByPRUIDVirusPTs.get(pruidConvert) && trendDataByPRUIDVirusPTs.get(pruidConvert).get(virusName) && trendDataByPRUIDVirusPTs.get(pruidConvert).get(virusName).length > 0) {
		// Set virus level counts
		const virusLevels = trendDataByVirusLevelSites.get(virusName) || new Map();
		d3.selectAll(".txtnumHigh").text(virusLevels.get("High")?.length || 0);
		d3.selectAll(".txtnumModerate").text(virusLevels.get("Moderate")?.length || 0);
		d3.selectAll(".txtnumLow").text(virusLevels.get("Low")?.length || 0);
		d3.selectAll(".txtnumNonDetect").text(virusLevels.get("Non-detect")?.length || 0);
		d3.selectAll(".txtnumNotAvailable").text(virusLevels.get("NA2")?.length || 0);
		
		// Show population coverage sentence
		d3.selectAll(".popCoverageSetence").style("display", "");
		
		// Handle comma between High and Moderate levels
		const hasHigh = virusLevels.get("High")?.length > 0;
		const hasModerate = virusLevels.get("Moderate")?.length > 0;
		d3.select("#fragComma1").style("display", hasHigh && hasModerate ? "" : "none");
	} else {
		// Reset all counts to 0 when no data
		d3.selectAll(".txtnumHigh, .txtnumModerate, .txtnumLow, .txtnumNonDetect, .txtnumNotAvailable").text(0);
		d3.selectAll(".popCoverageSetence").style("display", "none");
	}

	// Get virus levels and their counts
	const virusLevels = trendDataByVirusLevelSites.get(virusName);
	const levels = ["High", "Moderate", "Low", "Non-detect", "NA2"];
	
	// Handle visibility of level fragments - only show if count > 0
	levels.forEach(level => {
		let selector = level === "NA2" ? "NotAvailable" : level.replace("-", "");
		selector = level === "Non-detect" ? "NonDetect" : selector;
		const count = virusLevels?.get(level)?.length || 0;
		d3.selectAll(".frag" + selector).style("display", count > 0 ? "" : "none");
	});

	// Handle commas and conjunctions between fragments
	if(trendDataByVirusSites.size > 0) {
		const levelValue = {
			"NA2": 5,
			"NA1": 5,
			"Non-detect": 4,
			"Low": 3,
			"Moderate": 2,
			"Medium": 2,
			"High": 1
		};

		// Get unique levels that have non-zero counts
		const uniqueLevels = levels
			.filter(level => (virusLevels.get(level)?.length || 0) > 0)
			.sort((a, b) => levelValue[a] - levelValue[b]);

		// Reset all commas first
		d3.selectAll(".fragComma").text(", ").style("display", "none");

		// Add commas and "and" between visible fragments
		uniqueLevels.forEach((level, i) => {
			if (i < uniqueLevels.length - 1) {
				const comma = d3.select("#fragComma" + levelValue[level]);
				comma.style("display", "");
				
				// Use "and" for the last visible comma
				if (i === uniqueLevels.length - 2) {
					comma.text(language === "en" ? " and " : " et ");
				}
			}
		});
	}
}

function buildMapModular(mapJSON, sitesJSON, trendData, mapUpdate, mapVirus, popCovByPRUID, latestDatesByLocation,latestDateOverall) {
	function callback(value) {
		buildDescript(value,1,popCovByPRUID,latestDatesByLocation,latestDateOverall);
	}

	let provinceAbbrToPRUID = {
		"QC": "24",
		"NL": "10",
		"BC": "59",
		"NU": "62",
		"NT": "61",
		"NB": "13",
		"NS": "12",
		"SK": "47",
		"AB": "48",
		"PEI": "11",
		"YT": "60",
		"MB": "46",
		"ON": "35"
	}
	
	const textureNAMap = textures.lines().thinner(0.25).stroke("white").background("#949494");
	d3.select("#mapSVG").call(textureNAMap);
	const colorNAMap = textureNAMap.url();
	// let coloursByValueInOrder = ["#DB4437", "#F4B400", "#4285F4", "#DDD"];
	let coloursByValueInOrder = {
		"covN2":	["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		"fluA":		["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		"fluB":		["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		"rsv":		["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		"rsvA":		["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		"rsvB":		["#08519c", "#6baed6", "#c6dbef", "#DDD", colorNAMap],
		
		// "fluA": ["#a63603", "#fd8d3c", "#fdd0a2", "#DDD", colorNAMap],
		// "fluB": ["#a63603", "#fd8d3c", "#fdd0a2", "#DDD", colorNAMap],
		// "rsv": ["#54278f", "#9e9ac8", "#dadaeb", "#DDD", colorNAMap],
		// "rsvA": ["#54278f", "#9e9ac8", "#dadaeb", "#DDD", colorNAMap],
		// "rsvB": ["#54278f", "#9e9ac8", "#dadaeb", "#DDD", colorNAMap],
	};

	let groupedTrendData = d3.group(trendData, d => d.Location);
	let groupedTrendDataPTs = d3.group(trendData.filter(d => d.grouping == "Province"), d => parseInt(d.pruid), d => d.measureid);
	let groupedTrendDataCanada = d3.group(trendData.filter(d => d.grouping == "Canada"), d => d.pruid, d => d.measureid);

	const regionLevel = {
		"NA": "NA",
		"Non-detect": 0,
		"No detection": 0,
		"Not detected": 0,
		"Low": 1,
		"Moderate": 2,
		"High": 3
	}
	const regionLevelCanada = {
		"NA": 4,
		"Non-detect": 3,
		"No detection": 3,
		"Not detected": 3,
		"Low": 2,
		"Moderate": 1,
		"High": 0
	}

	let canadaRadiusLookup = {
		"NA": 50,
		"No detection": 66,
		"Non-detect": 66,
		"Not detected": 66,
		"Low": 50,
		"Moderate": 50,
		"High": 50
	}
	
	//update marker data province labeling lecu000e21a_e
	let markerRegionId = 'Province';
	let markerData = sitesJSON.objects.siteFeatures.geometries
	//console.log(markerData);
	markerData = markerData.filter(marker => {
		if(groupedTrendData.get(marker.properties["Location"])){
			return marker;
		}else{
			//console.log(marker.properties["Location"])
		}
	})	
	//console.log(markerData);
	markerData.map(md => {
		md.properties[markerRegionId] = provinceAbbrToPRUID[md.properties[markerRegionId]];
	})

	let mockData = { //key: pt id, value: numeric high, medium, low
		59: (groupedTrendDataPTs.get(59) && groupedTrendDataPTs.get(59).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(59).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		48: (groupedTrendDataPTs.get(48) && groupedTrendDataPTs.get(48).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(48).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		47: (groupedTrendDataPTs.get(47) && groupedTrendDataPTs.get(47).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(47).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		46: (groupedTrendDataPTs.get(46) && groupedTrendDataPTs.get(46).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(46).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		35: (groupedTrendDataPTs.get(35) && groupedTrendDataPTs.get(35).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(35).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		24: (groupedTrendDataPTs.get(24) && groupedTrendDataPTs.get(24).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(24).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		13: (groupedTrendDataPTs.get(13) && groupedTrendDataPTs.get(13).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(13).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		12: (groupedTrendDataPTs.get(12) && groupedTrendDataPTs.get(12).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(12).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		11: (groupedTrendDataPTs.get(11) && groupedTrendDataPTs.get(11).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(11).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		10: (groupedTrendDataPTs.get(10) && groupedTrendDataPTs.get(10).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(10).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		60: (groupedTrendDataPTs.get(60) && groupedTrendDataPTs.get(60).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(60).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		61: (groupedTrendDataPTs.get(61) && groupedTrendDataPTs.get(61).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(61).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
		62: (groupedTrendDataPTs.get(62) && groupedTrendDataPTs.get(62).get(mapVirus)) ? regionLevel[lookup(groupedTrendDataPTs.get(62).get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
	}
	const mockDataCanada = { //key: pt id, value: numeric high, medium, low
		1: groupedTrendDataCanada.get("") ? regionLevelCanada[lookup(groupedTrendDataCanada.get("").get(mapVirus)[0].Viral_Activity_Level,"en")] : "NA",
	}

	if (mapUpdate == 0) {
		map.wrapper(d3.select("#map"))
			.container(d3.select("#mapSVG"))
			.mapData(topojson.feature(mapJSON, mapJSON.objects.Can_PR2016))
			.markerRegionId(markerRegionId)
			.markerData(markerData)
			.data(mockData)
			.width(820)
			.xMap(-545)
			.defaultColour("#ddd")
			.legendIntervals([3, 2, 1, 0])
			.colourSeries(coloursByValueInOrder[mapVirus])
			.customLegendTextSeries(language == "en" ? ["High", "Moderate", "Low", "Not detected", "NA"] : ["Élevé", "Modéré", "Faible", "Indétectable", "S.O."])
			.legendTitle(language == "en" ? lookupVirus(mapVirus) + " wastewater viral activity level" : "Niveau d'activité viral des eaux usées pour " + lookupVirus(mapVirus))
			.legendTitleX(language == "en" ? -180 : -195)
			.legendTitleWidth(400)
			.canadaValue(lookup(groupedTrendData.get("Canada")[0].Viral_Activity_Level))
			.notApplicable(true)
			.borderColour("#828080")
			.interactive(true)
			.zoomable(true)
			.canadaBubble(true)
			.canadaRadius(canadaRadiusLookup[lookup(groupedTrendData.get("Canada")[0].Viral_Activity_Level)])
			.canadaPosition([150, 75])
			.decimalPlaces(2)
			.minRadius(25)
			.markerRadius(4)
			.markerOpacity(0.75)
			.callbackHover(callback)
			.callbackClick(callback)
			.callbackFocus(callback)
			.transitionDuration(0)
			.init()
			.render();

		buildDescript(1,mapUpdate,popCovByPRUID,latestDatesByLocation,latestDateOverall);
	}
	else {
		map
			.canadaValue(lookup(groupedTrendData.get("Canada")[0].Viral_Activity_Level))
			.canadaRadius(canadaRadiusLookup[groupedTrendData.get("Canada")[0].Viral_Activity_Level])
			.markerData(markerData)
			.colourSeries(coloursByValueInOrder[mapVirus])
			.legendTitle(language == "en" ? lookupVirus(mapVirus) + " viral activity level" : "Niveau d'activité viral pour " + lookupVirus(mapVirus))
			.updateValues(mockData);
		buildDescript(false,1,popCovByPRUID,latestDatesByLocation,latestDateOverall);
	}

	d3.selectAll(".canadaGroup").on("mouseover", function(d) {
		buildDescript(1,1,popCovByPRUID,latestDatesByLocation,latestDateOverall);
	}).on("focus", function(d) {
		buildDescript(1,1,popCovByPRUID,latestDatesByLocation,latestDateOverall);
	})

	d3.selectAll(".canadaCircle")
		.attr("fill", function(d) {
			return coloursByValueInOrder[mapVirus][mockDataCanada[1]];
		})
	d3.selectAll(".canadaCircleText")		
		.attr("fill", function(d) {
			return (mockDataCanada[1] == "2" || mockDataCanada[1] == "3") ? "black" : "white";
		})

	//delauney stuff, find marker closest to pointer
	let projection = map.projection()
	let points = map.markerData().map(d => {
		let point = [
			projection([d.coordinates[0], d.coordinates[1]])[0],
			projection([d.coordinates[0], d.coordinates[1]])[1]
		]
		return point;
	})
	const delaunay = Delaunay.from(points);

	let mapMarker;
	if (mapUpdate == 0) {
		mapMarker = map.markerGroup().append("g").attr('class', 'mapMarker')
			.html('<path d="M14,0 C21.732,0 28,5.641 28,12.6 C28,23.963 14,36 14,36 C14,36 0,24.064 0,12.6 C0,5.641 6.268,0 14,0 Z" id="Shape" fill="#0070ff"> </path> <circle id="Oval" fill="#fff" fill-rule="nonzero" cx="14" cy="14" r="7"> </circle>')
			.attr("width", 15)
			.attr("height", 30)
			.attr('stroke', 'black')

		mapMarker
			.attr("transform", `translate(-100, 0)`)
	}
	else {
		mapMarker = d3.select(".mapMarker")
	}

	map.container().on('pointermove', function(e, d) {

		let myPointData;

		//figure out what the closest point is
		if (map.currentZoomTransform()) {
			const p = map.currentZoomTransform().invert(d3.pointer(e));
			const i = delaunay.find(...p);
			myPointData = map.markerData()[i];
		}
		else {
			myPointData = map.markerData()[delaunay.find(...d3.pointer(e))];
		}

		//scale the mapMarker
		let markerInvertedScale = map.currentZoomTransform() ? 1 / map.currentZoomTransform().k : 1
		let markerX = 14 * markerInvertedScale
		let markerY = 37 * markerInvertedScale

		mapMarker
			.attr("transform", `translate(${((projection([myPointData.coordinates[0], myPointData.coordinates[1]])[0]) - markerX)}, ${(projection([myPointData.coordinates[0], myPointData.coordinates[1]])[1] - markerY)}) scale(${markerInvertedScale})`)


		//each time the map zooms, ensure that mapMarker is scaling down as well
		function callbackZoom() {
			let markerInvertedScale = map.currentZoomTransform() ? 1 / map.currentZoomTransform().k : 1
			let markerX = 14 * markerInvertedScale
			let markerY = 37 * markerInvertedScale
			mapMarker
				.attr("transform", `translate(${((projection([myPointData.coordinates[0], myPointData.coordinates[1]])[0]) - markerX)}, ${(projection([myPointData.coordinates[0], myPointData.coordinates[1]])[1] - markerY)}) scale(${markerInvertedScale})`)
		}

		map.callbackZoom(callbackZoom)


		//highlight closest point
		map.markerGroup().selectAll('circle.marker').each(function(d) {
			if (d.properties.Location == myPointData.properties.Location) {
				d3.select(this).style('fill', '#0070ff')
				d3.select(this).raise();
				mapMarker.raise();
			}
			else {
				d3.select(this).style('fill', null)
			}
		})


		let rowIndex = -1;

		Array.from($('#trendTable').DataTable().rows().data()).forEach(function(el, i) {
			if (el[0] == myPointData.properties.Location)
				rowIndex = parseInt(i / 5)
		});

		if (rowIndex != -1)
			$('#trendTable').DataTable().page(rowIndex).draw('page');

		//highlight related table entry
		let tableRows = d3.select("#trendTableDiv").selectAll('.trendTableRow');
		tableRows.filter(function(rowD, i) {
			if (myPointData.properties.Location == rowD[0]) {
				d3.select(this).style('background-color', '#0070ff').style("color", "white")
					.style("font-weight", "bold")
			}
			else {
				d3.select(this).style('background-color', null).style("color", null)
					.style("font-weight", null)
			}
			/*if (myPointData.properties.Location == rowD[0]) {
				d3.select(this).classed("selectedRow",true);
				 d3.select(this).style('background-color', '#0070ff').style("color", "white")
					.style("font-weight", "bold") 
					//break;
			}*/
			/* else {
				d3.select(this).classed("selectedRow",false);
				d3.select(this).style('background-color', null).style("color", null)
					.style("font-weight", null)
			} */
		})
	})

	map.invisGroup().selectAll('.marker').on('focus', function(e, d) {
		//set marker colours
		let mapPoints = map.markerGroup().selectAll('.marker')
		mapPoints.style('fill', null)
		let selectedInvisMarker = d3.select(this)
		let renderedMarker = mapPoints.filter(function(mD, i) {
			return selectedInvisMarker.data()[0].properties.Location == mD.properties.Location
		})


		renderedMarker.style('fill', '#0070ff').raise()
		mapMarker.raise();

		//scale the mapMarker
		let markerInvertedScale = map.currentZoomTransform() ? 1 / map.currentZoomTransform().k : 1
		let markerX = 14 * markerInvertedScale
		let markerY = 37 * markerInvertedScale

		//each time the map zooms, ensure that mapMarker is scaling down as well
		function callbackZoom() {
			let markerInvertedScale = map.currentZoomTransform() ? 1 / map.currentZoomTransform().k : 1
			let markerX = 14 * markerInvertedScale
			let markerY = 37 * markerInvertedScale
			mapMarker.attr("transform", `translate(${renderedMarker.attr("cx") - markerX}, ${renderedMarker.attr("cy") - markerY}) scale(${markerInvertedScale})`).raise()
		}

		map.callbackZoom(callbackZoom)

		//move map marker
		mapMarker.attr("transform", `translate(${renderedMarker.attr("cx") - markerX}, ${renderedMarker.attr("cy") - markerY}) scale(${markerInvertedScale})`).raise()

		//highlight related table entry
		let tableRows = d3.select("#trendTableDiv").selectAll('.trendTableRow');
		tableRows.filter(function(rowD, i) {
			if (selectedInvisMarker.data()[0].properties.Location == rowD[0]) {
				d3.select(this).style('background-color', '#0070ff').style("color", "white")
					.style("font-weight", "bold")
			}
			else {
				d3.select(this).style('background-color', null).style("color", null)
					.style("font-weight", null)
			}
		})
	})
}

function buildKeyUpdateBubbles(latestDataCanadaByVirus){
	// console.log(latestDataCanadaByVirus.keys());
	let virusKeys = ["covN2","fluA","fluB","rsv"]
	//console.log("virusKeys",virusKeys);
	virusKeys.forEach(function(virus,ind){
		d3.selectAll(".canadaValBadge-" + virus).classed(lookup((latestDataCanadaByVirus.get(virus)[0].Viral_Activity_Level).toLowerCase(),"en"),true).text(function(badge,ind2){
			// d3.select(this).classed(virus,true).classed(lookup(latestDataCanadaByVirus.get(virus)[0].Viral_Activity_Level.toLowerCase()),true);
			return lookup(latestDataCanadaByVirus.get(virus)[0].Viral_Activity_Level);
		})
		d3.selectAll(".canadaValText-" + virus).text(function(badge,ind2){
			return lookup(latestDataCanadaByVirus.get(virus)[0].Viral_Activity_Level).toLowerCase();
		})
	})
}


// load data
var csvfiles = [
	'/src/data/wastewater/wastewater-date.csv' // 3
]

var promises = [];
csvfiles.forEach(function(url) {
	promises.push(d3.csv(url))
});


if (Promise && !Promise.allSettled) {
	Promise.allSettled = function(promises) {
		return Promise.all(promises.map(function(promise) {
			return promise.then(function(value) {
				return { state: 'fulfilled', value: value };
			}).catch(function(reason) {
				return { state: 'rejected', reason: reason };
			});
		}));
	};
}

Promise.allSettled(promises).then(function(values) {
	changeDates(values[0].value.columns[0])
})

function changeDates(date) {
	d3.selectAll(".reportUpdateDate").text(formatTimeLong(d3.timeParse("%Y-%m-%d")(date)));
	d3.selectAll(".dateModified").text(date);
	$(document).ready(function() {
		// document.addEventListener('DOMContentLoaded', function() {
		if (language == "en") {
			d3.selectAll(".reportDate").attr("title", "as of " + formatTimeLong(d3.timeParse("%Y-%m-%d")(date)));
			d3.selectAll(".updateDateTitle").text("as of " + formatTimeLong(d3.timeParse("%Y-%m-%d")(date)));			
		}
		else {
			d3.selectAll(".reportDate").attr("title", "au " + formatTimeLong(d3.timeParse("%Y-%m-%d")(date)));
			d3.selectAll(".updateDateTitle").text("en date du " + formatTimeLong(d3.timeParse("%Y-%m-%d")(date)));
		}
		/* d3.selectAll(".updateDate").text(formatTimeLong(d3.timeParse("%Y-%m-%d")(date))); */
	})
}