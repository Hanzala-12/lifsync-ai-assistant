UTILITY_TAXONOMY = {
    "Electricity": {
        "label": "Electricity",
        "icon": "zap",
        "providers": [
            {"id": "LESCO", "name": "LESCO", "region": "Lahore"},
            {"id": "IESCO", "name": "IESCO", "region": "Islamabad"},
            {"id": "FESCO", "name": "FESCO", "region": "Faisalabad"},
            {"id": "GEPCO", "name": "GEPCO", "region": "Gujranwala"},
            {"id": "MEPCO", "name": "MEPCO", "region": "Multan"},
            {"id": "HESCO", "name": "HESCO", "region": "Hyderabad"},
            {"id": "PESCO", "name": "PESCO", "region": "Peshawar"},
            {"id": "QESCO", "name": "QESCO", "region": "Quetta"},
            {"id": "SEPCO", "name": "SEPCO", "region": "Sukkur"},
            {"id": "TESCO", "name": "TESCO", "region": "Tribal Areas"},
        ],
    },
    "Gas": {
        "label": "Gas",
        "icon": "flame",
        "providers": [
            {"id": "SNGPL", "name": "SNGPL", "region": "North Pakistan"},
            {"id": "SSGC", "name": "SSGC", "region": "South Pakistan"},
        ],
    },
    "Internet": {
        "label": "Internet & Telecom",
        "icon": "wifi",
        "providers": [
            {"id": "PTCL_BB", "name": "PTCL Broadband", "region": "Nationwide"},
            {"id": "PTCL_LANDLINE", "name": "PTCL Landline", "region": "Nationwide"},
            {"id": "STORMFIBER", "name": "StormFiber", "region": "Karachi/Lahore"},
            {"id": "NAYATEL", "name": "Nayatel", "region": "Islamabad"},
        ],
    },
    "Water": {
        "label": "Water",
        "icon": "droplets",
        "providers": [
            {"id": "WASA_LHR", "name": "WASA Lahore", "region": "Lahore"},
            {"id": "KWSB", "name": "KW&SB", "region": "Karachi"},
        ],
    },
}

PROVIDER_TO_CATEGORY = {
    provider["id"]: category
    for category, data in UTILITY_TAXONOMY.items()
    for provider in data["providers"]
}

ALL_PROVIDER_IDS = list(PROVIDER_TO_CATEGORY.keys())
