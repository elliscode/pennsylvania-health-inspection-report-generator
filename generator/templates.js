// Item layouts of the two report forms seen in the sample data.
//
// Each block is one band of the report (risk factors, good retail practices,
// certification) with a left and right column of [section, items] groups.
// A section of null continues the column without a heading.
//
// riskFactorMax: items 1..N are "risk factor / public health intervention"
// items. The report's "No. of Risk Factors" is the count of those marked Out.
//
// layout: "montco" templates print Montgomery County's report layout instead
// of the PA Dept. of Agriculture one. Their items carry a third value, the
// statuses that item allows (the choices printed for the inspector to circle);
// an item may also be left uncircled (not assessed), as on follow-ups.

window.TEMPLATES = {
  standard57: {
    label: "Standard: 57 items (PA Dept. of Agriculture and most local agencies)",
    riskFactorMax: 28,
    blocks: [
      {
        key: "risk",
        title: "FOODBORNE ILLNESS RISK FACTORS AND PUBLIC HEALTH INTERVENTIONS",
        subtitle: [
          "Risk Factors are important practices and procedures identified as the most prevalent contributing factors of foodborne illness or injury.",
          "Public Health Intervention are control measures to prevent foodborne illness or injury.",
        ],
        legend: true,
        left: [
          ["Supervision", [
            [1, "Person in charge present, demonstrates knowledge, & performs duties"],
          ]],
          ["Employee Health", [
            [2, "Management, food employee & conditional food employee knowledge, responsibilities & reporting"],
            [3, "Proper use of restriction & exclusion"],
            [4, "Procedure for responding to vomiting & diarrheal events"],
          ]],
          ["Good Hygienic Practices", [
            [5, "Proper eating, tasting, drinking, or tobacco use"],
            [6, "No discharge from eyes, nose, & mouth"],
          ]],
          ["Preventing Contamination by Hands", [
            [7, "Hands clean & properly washed"],
            [8, "No bare hand contact with RTE food or a pre-approved alternate method properly followed"],
            [9, "Adequate handwashing sinks properly supplied & accessible"],
          ]],
          ["Approved Source", [
            [10, "Food obtained from approved source"],
            [11, "Food received at proper temperature"],
            [12, "Food in good condition, safe, & unadulterated"],
            [13, "Required records available: shellstock tags, parasite destruction"],
          ]],
        ],
        right: [
          ["Protection From Contamination", [
            [14, "Food separated & protected"],
            [15, "Food-contact surfaces: cleaned & sanitized"],
            [16, "Proper disposition of returned, previously served, reconditioned, & unsafe food"],
          ]],
          ["Time/Temperature Control for Safety", [
            [17, "Proper cooking time & temperatures"],
            [18, "Proper reheating procedures for hot holding"],
            [19, "Proper cooling time & temperatures"],
            [20, "Proper hot holding temperatures"],
            [21, "Proper cold holding temperatures"],
            [22, "Proper date marking & disposition"],
            [23, "Time as a public health control: procedures & records"],
          ]],
          ["Consumer Advisory", [
            [24, "Consumer advisory provided for raw / undercooked foods"],
          ]],
          ["Highly Susceptible Population", [
            [25, "Pasteurized foods used; prohibited foods not offered"],
          ]],
          ["Food/Color Additives & Toxic Substances", [
            [26, "Food additives: approved & properly used"],
            [27, "Toxic substances properly identified, stored & used; held for retail sale, properly stored"],
          ]],
          ["Conformance with Approved Procedures", [
            [28, "Compliance with variance, specialized process, reduced oxygen packaging criteria or HACCP plan"],
          ]],
        ],
      },
      {
        key: "grp",
        title: "GOOD RETAIL PRACTICES",
        subtitle: [
          "Good Retail Practices are preventative measures to control the addition of pathogens, chemicals, and physical objects into foods.",
        ],
        left: [
          ["Safe Food & Water", [
            [29, "Pasteurized eggs used where required"],
            [30, "Water & ice from approved source"],
            [31, "Variance obtained for specialized processing methods"],
          ]],
          ["Food Temperature Control", [
            [32, "Proper cooling methods used; adequate equipment for temperature control"],
            [33, "Plant food properly cooked for hot holding"],
            [34, "Approved thawing methods used"],
            [35, "Thermometers provided & accurate"],
          ]],
          ["Food Identification", [
            [36, "Food properly labeled; original container"],
          ]],
          ["Prevention of Food Contamination", [
            [37, "Insects, rodents & animals not present"],
            [38, "Contamination prevented during food preparation, storage & display"],
            [39, "Personal cleanliness"],
            [40, "Wiping cloths: properly used & stored"],
            [41, "Washing fruit & vegetables"],
          ]],
        ],
        right: [
          ["Proper Use of Utensils", [
            [42, "In-use utensils: properly stored"],
            [43, "Utensils, equipment & linens: properly stored, dried & handled"],
            [44, "Single-use/single-service articles: properly stored & used"],
            [45, "Gloves used properly"],
          ]],
          ["Utensils, Equipment & Vending", [
            [46, "Food & non-food contact surfaces cleanable, properly designed, constructed, & used"],
            [47, "Warewashing facilities: installed, maintained & used; test strips"],
            [48, "Non-food contact surfaces clean"],
          ]],
          ["Physical Facilities", [
            [49, "Hot & cold water available; adequate pressure"],
            [50, "Plumbing installed; proper backflow devices"],
            [51, "Sewage & waste water properly disposed"],
            [52, "Toilet facilities: properly constructed, supplied, cleaned"],
            [53, "Garbage/refuse properly disposed; facilities maintained"],
            [54, "Physical facilities installed, maintained, & clean"],
            [55, "Adequate ventilation & lighting; designated areas used"],
          ]],
        ],
      },
      {
        key: "cert",
        title: "FOOD EMPLOYEE CERTIFICATION",
        left: [
          ["Certified Food Employee", [
            [56, "Certified Food Employee employed; acts as PIC; accessible"],
          ]],
        ],
        right: [
          ["Certificate", [
            [57, "Certified food manager certificate: valid & properly displayed"],
          ]],
        ],
      },
    ],
  },

  chester55: {
    label: "Chester County: 55 items",
    riskFactorMax: 27,
    blocks: [
      {
        key: "risk",
        title: "FOODBORNE ILLNESS RISK FACTORS AND PUBLIC HEALTH INTERVENTIONS",
        subtitle: [
          "Risk Factors are important practices and procedures identified as the most prevalent contributing factors of foodborne illness or injury.",
          "Public Health Intervention are control measures to prevent foodborne illness or injury.",
        ],
        legend: true,
        left: [
          ["Supervision", [
            [1, "Person in charge present, demonstrates knowledge, & performs duties"],
          ]],
          ["Employee Health", [
            [2, "Management & food employee knowledge, responsibilities & reporting"],
            [3, "Proper use of restriction & exclusion"],
          ]],
          ["Good Hygienic Practices", [
            [4, "Proper eating, tasting, drinking, or tobacco use"],
            [5, "No discharge from eyes, nose, and mouth"],
          ]],
          ["Preventing Contamination by hands", [
            [6, "Hands clean & properly washed"],
            [7, "No bare hand contact with RTE foods or approved alternate method properly followed"],
            [8, "Adequate handwashing facilities supplied & accessible"],
          ]],
          ["Approved Source", [
            [9, "Food obtained from approved source"],
            [10, "Food received at proper temperature"],
            [11, "Food in good condition, safe, & unadulterated"],
            [12, "Required records available: shellstock tags, parasite destruction"],
          ]],
          ["Protection From Contamination", [
            [13, "Food separated & protected from cross contamination"],
          ]],
        ],
        right: [
          [null, [
            [14, "Food-contact surfaces: cleaned & sanitized"],
            [15, "Proper disposition of returned, previously served, reconditioned, & unsafe food"],
          ]],
          ["Time/Temperature Controlled for Safety Food (TCS Food)", [
            [16, "Proper cooking time & temperature"],
            [17, "Proper reheating procedures for hot holding"],
            [18, "Proper cooling time & temperature"],
            [19, "Proper hot holding temperature"],
            [20, "Proper cold holding temperature"],
            [21, "Proper date marking & disposition"],
            [22, "Time as a public health control; procedures & record"],
          ]],
          ["Consumer Advisory", [
            [23, "Consumer advisory provided for raw or undercooked foods"],
          ]],
          ["Highly Susceptible Population", [
            [24, "Pasteurized foods used; prohibited foods not offered"],
          ]],
          ["Chemical", [
            [25, "Food additives: approved & properly used"],
            [26, "Toxic substances properly identified, stored & used"],
          ]],
          ["Conformance with Approved Procedure", [
            [27, "Compliance with variance, specialized process, & HACCP plan"],
          ]],
        ],
      },
      {
        key: "grp",
        title: "GOOD RETAIL PRACTICES",
        subtitle: [
          "Good Retail Practices are preventative measures to control the addition of pathogens, chemicals, and physical objects into foods.",
        ],
        left: [
          ["Safe Food and Water", [
            [28, "Pasteurized eggs used where required"],
            [29, "Water & ice from approved source"],
            [30, "Variance obtained for specialized processing methods"],
          ]],
          ["Food Temperature Control", [
            [31, "Proper cooling methods used; adequate equipment for temperature control"],
            [32, "Fruits and vegetables cooked properly for hot holding"],
            [33, "Approved thawing methods used"],
            [34, "Thermometer provided & accurate"],
          ]],
          ["Food Identification", [
            [35, "Food properly labeled; original container"],
          ]],
          ["Prevention of Food Contamination", [
            [36, "Insects, rodents & animals not present"],
            [37, "Contamination prevented during food preparation, storage & display"],
            [38, "Personal cleanliness"],
            [39, "Wiping cloths: properly used & stored"],
            [40, "Washing fruit & vegetables"],
          ]],
        ],
        right: [
          ["Proper Use of Utensils", [
            [41, "In-use utensils: properly stored"],
            [42, "Utensils, equipment & linens: properly stored, dried & handled"],
            [43, "Single-use & single-service articles: properly stored & used"],
            [44, "Gloves used properly"],
          ]],
          ["Utensils, Equipment and Vending", [
            [45, "Food & non-food contact surfaces cleanable, properly designed, constructed, & used"],
            [46, "Warewashing facilities: installed, maintained, & used; test strips"],
            [47, "Non-food contact surfaces clean"],
          ]],
          ["Physical Facilities", [
            [48, "Hot & cold water available; adequate pressure"],
            [49, "Plumbing installed; proper backflow devices"],
            [50, "Sewage & waste water properly disposed"],
            [51, "Toilet facilities: properly constructed, supplied, & cleaned"],
            [52, "Garbage & refuse properly disposed; facilities maintained"],
            [53, "Physical facilities installed, maintained, & clean"],
            [54, "Adequate ventilation & lighting; designated areas used"],
          ]],
        ],
      },
      {
        key: "cert",
        title: "FOOD EMPLOYEE CERTIFICATION",
        left: [
          ["Certified Food Manager", [
            [55, "Certification displayed properly and is up-to-date."],
          ]],
        ],
        right: [],
      },
    ],
  },

  montco56: {
    label: "Montgomery County (MCOPH): 56 items",
    layout: "montco",
    text: {
      agencyTitle: "INSPECTION REPORT FOR FOOD ESTABLISHMENTS",
      statusLegend: "Circle designated compliance status (IN OUT N/O N/A) for each number item",
      markLegend: "Mark \"X\" in appropriate box for COS and/or R",
      riskNote: "Risk factors are improper practices or procedures identified as the most prevalent contributing factors of foodborne illness or injury. Public Health interventions are control measures to prevent foodborne illness or injury.",
      grpSubtitle: "Good Retail Practices are preventative measures to control the addition of pathogens, chemicals, and physical objects into foods.",
      emergency: "In the event of an emergency, power outage, loss of water supply, loss of hot water, fire, flood, sewage leak / back-up or other imminent health hazard; facility MUST cease all operations and notify MCOPH immediately. Failure to comply may result in legal action.",
      observationsNotice: "Violations cited in this report must be corrected within the time frames below, or as stated in section 8-405.11 of the food code.",
    },
    riskFactorMax: 29,
    blocks: [
      {
        key: "risk",
        title: "FOODBORNE ILLNESS RISK FACTORS AND PUBLIC HEALTH INTERVENTIONS",
        left: [
          ["Supervision", [
            [1, "Person in charge present, demonstrates knowledge, and performs duties", ["In", "Out"]],
            [2, "Certified Food Protection Manager", ["In", "Out", "N/A"]],
          ]],
          ["Employee Health", [
            [3, "Management, food employees and conditional employee; knowledge, responsibilities and reporting", ["In", "Out"]],
            [4, "Proper use of restriction and exclusion", ["In", "Out"]],
            [5, "Procedures for responding to vomiting and diarrheal events", ["In", "Out"]],
          ]],
          ["Good Hygienic Practices", [
            [6, "Proper eating, tasting, drinking or tobacco use", ["In", "Out", "N/O"]],
            [7, "No discharge from eyes, nose, and mouth", ["In", "Out", "N/O"]],
          ]],
          ["Preventing Contamination By Hands", [
            [8, "Hands clean & properly washed", ["In", "Out", "N/O"]],
            [9, "No bare hand contact with RTE food or a pre-approved alternative procedure properly allowed", ["In", "Out", "N/A", "N/O"]],
            [10, "Adequate handwashing facilities supplied & accessible", ["In", "Out"]],
          ]],
          ["Approved Source", [
            [11, "Food obtained from approved source", ["In", "Out"]],
            [12, "Food received at proper temperature", ["In", "Out", "N/A", "N/O"]],
            [13, "Food in good condition, safe, & unadulterated", ["In", "Out"]],
            [14, "Required records available; shellstock tags, parasite destruction", ["In", "Out", "N/A", "N/O"]],
          ]],
          ["Protection from Contamination", [
            [15, "Food separated & protected", ["In", "Out", "N/A", "N/O"]],
            [16, "Food-contact surfaces; cleaned & sanitized", ["In", "Out", "N/A"]],
            [17, "Proper disposition of returned, previously served, reconditioned, & unsafe food", ["In", "Out"]],
          ]],
        ],
        right: [
          ["Time/Temperature Control for Safety", [
            [18, "Proper cooking time & temperature", ["In", "Out", "N/A", "N/O"]],
            [19, "Proper reheating procedures for hot holding", ["In", "Out", "N/A", "N/O"]],
            [20, "Proper cooling time & temperature", ["In", "Out", "N/A", "N/O"]],
            [21, "Proper hot holding temperatures", ["In", "Out", "N/A", "N/O"]],
            [22, "Proper cold holding temperatures", ["In", "Out", "N/A", "N/O"]],
            [23, "Proper date marking & disposition", ["In", "Out", "N/A", "N/O"]],
            [24, "Time as a public health control; procedures & record", ["In", "Out", "N/A", "N/O"]],
          ]],
          ["Consumer Advisory", [
            [25, "Consumer advisory provided for raw/undercooked foods", ["In", "Out", "N/A"]],
          ]],
          ["Highly Susceptible Populations", [
            [26, "Pasteurized foods used; prohibited foods not offered", ["In", "Out", "N/A"]],
          ]],
          ["Food/Color Additivies and Toxic Substances", [
            [27, "Food additives: approved & properly used", ["In", "Out", "N/A"]],
            [28, "Toxic substances properly identified, stored, & used", ["In", "Out", "N/A"]],
          ]],
          ["Conformance with Approved Procedures", [
            [29, "Compliance with variance/specialized process/HACCP", ["In", "Out", "N/A"]],
          ]],
        ],
      },
      {
        key: "grp",
        title: "GOOD RETAIL PRACTICES",
        left: [
          ["Safe Food and Water", [
            [30, "Pasteurized eggs used where required", ["In", "Out"]],
            [31, "Water & ice from approved source", ["In", "Out"]],
            [32, "Variance obtained for specialized processing methods", ["In", "Out", "N/A"]],
          ]],
          ["Food Temperature Control", [
            [33, "Proper cooling methods used; adequate equipment for temperature control", ["In", "Out"]],
            [34, "Plant food properly cooked for hot holding", ["In", "Out", "N/A", "N/O"]],
            [35, "Approved thawing methods used", ["In", "Out", "N/A", "N/O"]],
            [36, "Thermometers provided & accurate", ["In", "Out"]],
          ]],
          ["Food Identification", [
            [37, "Food properly labeled; original container", ["In", "Out"]],
          ]],
          ["Prevention of Food Contamination", [
            [38, "Insect, rodents & animals not present", ["In", "Out"]],
            [39, "Contamination prevented during food preparation, storage and display", ["In", "Out"]],
            [40, "Personal cleanliness", ["In", "Out"]],
            [41, "Wiping cloths; properly used & stored", ["In", "Out"]],
            [42, "Washing fruits & vegetables", ["In", "Out"]],
          ]],
          ["Proper Use of Utensils", [
            [43, "In-use utensils; properly stored", ["In", "Out"]],
          ]],
        ],
        right: [
          ["Proper Use of Utensils", [
            [44, "Utensils, equipment & linens; properly stored, dried, & handled", ["In", "Out"]],
            [45, "Single-use & single-service articles; properly stored & used", ["In", "Out"]],
            [46, "Gloves used properly", ["In", "Out"]],
          ]],
          ["Utensils, Equipment and Vending", [
            [47, "Food & non-food contact surfaces cleanable, properly designed, constructed & used", ["In", "Out"]],
            [48, "Warewashing facilities; installed, maintained, & used; test strips", ["In", "Out"]],
            [49, "Non-food contact surfaces clean", ["In", "Out"]],
          ]],
          ["Physical Facilities", [
            [50, "Hot & cold water available; adequate pressure", ["In", "Out"]],
            [51, "Plumbing installed; proper backflow devices", ["In", "Out"]],
            [52, "Sewage & waste water properly disposed", ["In", "Out"]],
            [53, "Toilet facilities; properly constructed, supplied, & cleaned", ["In", "Out"]],
            [54, "Garbage & refuse properly disposed; facilities maintained", ["In", "Out"]],
            [55, "Physical facilities installed, maintained, and clean", ["In", "Out"]],
            [56, "Adequate ventilation and lighting; designated areas used", ["In", "Out"]],
          ]],
        ],
      },
    ],
  },
};

// Flat list of [number, text] for a template, in number order.
window.templateItems = function (tplKey) {
  const tpl = window.TEMPLATES[tplKey];
  const out = [];
  for (const b of tpl.blocks) {
    for (const side of [b.left, b.right]) {
      for (const [, items] of side) out.push(...items);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
};
