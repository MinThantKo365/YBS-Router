/**
 * Bilingual UI copy (English / Myanmar).
 *
 * Keys are flat dotted strings so components stay readable. `my` is typed as
 * `typeof en`, so a missing Burmese string is a compile-time error.
 */

export type Lang = 'en' | 'my'

export const LANGUAGES: ReadonlyArray<{ id: Lang; label: string; short: string }> = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'my', label: 'မြန်မာ', short: 'မြ' },
]

const en = {
  'app.title': 'YBS Route Explorer',
  'app.subtitle': 'Yangon Bus Service routes, stops & bus tracking',
  'app.searchPlaceholder': 'Search route number, line name or agency…',
  'app.searchLabel': 'Search YBS routes',
  'app.searchClear': 'Clear search',
  'app.searchHint': 'Press / to search',
  'app.languageLabel': 'Language',
  'app.routesCount': '{count} routes',
  'app.routeCountOne': '1 route',
  'app.staticBadge': 'Static data',
  'app.demoBadge': 'Demo simulation',
  'app.liveBadge': 'Live GPS',

  'tabs.label': 'Information panels',
  'tabs.routes': 'Routes',
  'tabs.stops': 'Stops',
  'tabs.info': 'Route info',
  'tabs.bus': 'Bus',

  'tabs.search': 'Find a stop',
  'tabs.journey': 'Journey',

  'journey.eyebrow': 'Live journey tracking',
  'journey.title': 'Journey planner',
  'journey.liveTracking': 'Live location',
  'journey.realGpsNote':
    'Following your real GPS location. The alert sounds before your destination stop.',
  'journey.offRoute':
    'You are away from the bus route — the stop count may be approximate.',
  'journey.simNote':
    'Simulated ride along the real YBS route — separate from your GPS position.',
  'journey.pickDestination': 'Tap a stop on the map to set your destination',
  'journey.nearbyTitle': 'Stops near you',
  'journey.nearbySubtitle':
    'Tap a stop to ride to it. Buses that serve it are listed.',
  'journey.nearestStopHere': 'Nearest stop to you',
  'journey.destination': 'Destination',
  'journey.cancelDestination': 'Change destination',
  'journey.planning': 'Finding YBS buses…',
  'journey.optionsTitle': 'Available YBS buses',
  'journey.noOptions':
    'No YBS bus found from near your location to this destination. Try moving closer to a stop on the route.',
  'journey.optionsError': 'The bus search failed. Try again.',
  'journey.boarding': 'Board at',
  'journey.destinationStop': 'Ride to',
  'journey.stopsBetween': '{count} stops',
  'journey.oneStopBetween': '1 stop',
  'journey.walkTo': 'Walk {distance} to the boarding stop',
  'journey.fromStart': 'Starts at the route beginning (no nearby stop found)',
  'journey.start': 'Start journey',
  'journey.simulateTest': 'Test (simulate)',
  'journey.pause': 'Pause',
  'journey.resume': 'Resume',
  'journey.restart': 'Restart',
  'journey.end': 'End journey',
  'journey.currentStop': 'Current stop',
  'journey.nextStop': 'Next stop',
  'journey.remainingStops': 'Stops to go',
  'journey.remainingDistance': 'Distance to destination',
  'journey.progress': 'Journey progress',
  'journey.destinationHint':
    'Choose a stop from the "Stops near you" popup, or tap any stop on the map.',
  'journey.locationFirstHint':
    'Open My Location first — stops near you will pop up automatically.',
  'journey.nearbyCount': '{count} stops near you',
  'journey.nearestStops': 'Nearest stops',
  'journey.noLocation':
    'Your location is off — buses are matched from the route start instead.',
  'journey.alertTitle': 'Get ready to exit!',
  'journey.alertMessage': 'Get ready to exit at your stop.',
  'journey.arrivedTitle': 'You have arrived',
  'journey.arrivedMessage':
    'You have reached your destination.',
  'journey.dismiss': 'Dismiss',

  'nav.recenter': 'Recenter on my location',
  'nav.exit': 'Exit navigation',
  'nav.endNavigation': 'End',
  'nav.done': 'Done',

  'stopsPanel.label': 'Stop panels',
  'stopsPanel.list': 'Stops',
  'stopsPanel.find': 'Find a stop',

  'stopSearch.title': 'Find a stop · all YBS buses',
  'stopSearch.subtitle': 'Search any stop or road name (English or Myanmar) to see which buses serve it.',
  'stopSearch.placeholder': 'Stop or road name…',
  'stopSearch.label': 'Search stop names across all YBS routes',
  'stopSearch.clear': 'Clear stop search',
  'stopSearch.building': 'Building the stop index…',
  'stopSearch.buildingHint': 'This runs once — every route file is scanned so later searches are instant.',
  'stopSearch.minChars': 'Type at least 2 characters to search.',
  'stopSearch.idleTitle': 'Type a stop name',
  'stopSearch.idleBody':
    'Results show every YBS bus that passes the stop — tap a bus number to open its route.',
  'stopSearch.emptyTitle': 'No stops found',
  'stopSearch.emptyBody':
    'Try a shorter query, another spelling, or the Myanmar name of the stop.',
  'stopSearch.results': '{count} stops found',
  'stopSearch.busChipAria': 'Open YBS {number} at this stop',
  'stopSearch.showAll': 'all',
  'stopSearch.showLess': 'less',

  'selector.eyebrow': 'Yangon bus network',
  'selector.title': 'Select a YBS route',
  'selector.showing': 'Showing {shown} of {total}',
  'selector.loading': 'Loading routes…',
  'selector.emptyTitle': 'No routes found',
  'selector.emptyBody':
    'The route catalog is empty. Check that the YBS-Bus-Data folder is available.',
  'selector.noMatchTitle': 'No matching routes',
  'selector.noMatchBody': 'Try a number like 36, or a line or agency name.',
  'selector.degraded':
    'The route catalog could not be loaded. Routes discovered from local data files are shown instead.',
  'selector.retry': 'Retry',
  'selector.errorTitle': "Couldn't load routes",
  'selector.chipAria': 'Select YBS route {name}',

  'route.stops': '{count} stops',
  'route.start': 'Starting point',
  'route.end': 'Destination',
  'route.agency': 'Agency',
  'route.payment': 'QR payment',
  'route.paymentSupported': 'Supported',
  'route.paymentUnavailable': 'Not available',
  'route.type': 'Route type',
  'route.distance': 'Route length',
  'route.distanceNote':
    'Measured as straight lines between consecutive stops — the real road distance is longer.',
  'route.infoTitle': 'Route information',
  'route.direction': 'Direction',
  'route.oneWayNote':
    'Stops follow the travel order in the source data. Round-trip files include the return leg.',
  'route.roundTrip': 'Round trip',
  'route.loopNote':
    'This route is a round trip: after reaching the destination it returns to the starting terminal.',
  'route.dataSource': 'Data source',
  'route.dataSourceNote': 'Static route data — not live vehicle positions.',
  'route.warnings': 'Data notices ({count})',
  'route.loading': 'Loading route…',
  'route.emptyTitle': 'Choose a route',
  'route.emptyBody':
    'Select a YBS bus number to see its route, stops and information.',
  'route.busStatus': 'Bus status',
  'route.nextStop': 'Next stop',
  'route.noNextStop': 'Terminus',
  'route.noBusFix': 'No live bus data',

  'stops.title': 'Bus stops',
  'stops.count': '{count} stops',
  'stops.filterPlaceholder': 'Filter stops…',
  'stops.filterLabel': 'Filter stop list',
  'stops.emptyTitle': 'No stops to show',
  'stops.emptyBody': 'Select a route to see its stops.',
  'stops.noMatch': 'No stops match “{query}”.',
  'stops.startBadge': 'Start',
  'stops.endBadge': 'End',
  'stops.destinationBadge': 'Destination',
  'stops.stopBadge': 'Stop {n}',
  'stops.loading': 'Loading stops…',
  'stops.selectAria': 'Show stop {n}, {name}, on the map',

  'bus.title': 'Current bus',
  'bus.statusLabel': 'Tracking status',
  'bus.status.unavailable': 'No live data',
  'bus.status.simulated': 'Simulated',
  'bus.status.live': 'Live GPS',
  'bus.status.connecting': 'Connecting',
  'bus.status.paused': 'Paused',
  'bus.status.error': 'Feed error',
  'bus.emptyTitle': 'No live bus position',
  'bus.emptyBody':
    'The YBS dataset contains route and stop coordinates only — it has no real-time GPS. Connect a GPS feed, or run the demo simulation below.',
  'bus.startDemo': 'Run demo simulation',
  'bus.pause': 'Pause',
  'bus.resume': 'Resume',
  'bus.stop': 'Stop',
  'bus.restart': 'Restart',
  'bus.speed': 'Demo speed',
  'bus.speedOption': '×{value}',
  'bus.demoNote':
    'This is a simulated bus moving along the route for demonstration — it is not a real vehicle.',
  'bus.liveNote': 'Receiving live GPS coordinates.',
  'bus.notConfigured': 'No live GPS feed configured',
  'bus.configureHint':
    'Set VITE_YBS_BUS_WS_URL (WebSocket) or VITE_YBS_BUS_API_URL (HTTP polling) to receive real GPS coordinates.',
  'bus.connectLive': 'Connect live feed',
  'bus.lat': 'Latitude',
  'bus.lng': 'Longitude',
  'bus.nearest': 'Nearest stop',
  'bus.next': 'Next stop',
  'bus.toNext': 'To next stop',
  'bus.progress': 'Route progress',
  'bus.updated': 'Updated {time}',
  'bus.atTerminus': 'The bus has reached the terminus.',
  'bus.stale':
    'No update for over 45 seconds — the live signal may be stale.',
  'bus.errorTitle': 'Live feed problem',
  'bus.heading': 'Heading',
  'bus.speedLabel': 'Speed',
  'bus.accuracyLabel': 'Accuracy',
  'bus.speedValue': '{value} km/h',
  'bus.sourceSimulated': 'Simulated vehicle',
  'bus.sourceLive': 'Live vehicle',
  'bus.userLocation': 'My location',
  'bus.showMyLocation': 'Show my location',
  'bus.stopMyLocation': 'Hide my location',
  'bus.locationDenied':
    'Location permission was denied. Enable it in your browser settings to see your position.',
  'bus.locationUnavailable': 'Geolocation is not available in this browser.',
  'bus.locationError': "Couldn't get your location. Try again.",
  'bus.locating': 'Locating…',
  'bus.accuracy': 'Accuracy ±{value}',
  'bus.offRoute': '{distance} from the route',
  'bus.noRoute': 'Select a route to track a bus.',

  'map.fitRoute': 'Fit route',
  'map.myLocation': 'My location',
  'map.legend': 'Legend',
  'map.legendStart': 'Start',
  'map.legendEnd': 'End',
  'map.legendStop': 'Bus stop',
  'map.legendBus': 'Bus',
  'map.legendYou': 'You',
  'map.streetsToggle': 'Follow streets',
  'map.streetsOn': 'Following streets',
  'map.streetsLoading': 'Tracing streets…',
  'map.streetsFallback': 'Direct line (street data unavailable)',
  'map.fullscreen': 'Full screen map',
  'map.exitFullscreen': 'Exit full screen',
  'map.emptyTitle': 'Pick a YBS route to begin',
  'map.emptyBody':
    'The selected route, its stops and direction will appear here.',
  'map.tileError': "Map tiles couldn't load. Check your internet connection.",
  'map.stopPopupSequence': 'Stop {n} of {total}',
  'map.youPopupTitle': 'Your location',

  'error.notFound': 'The route file could not be found.',
  'error.invalid': 'The route file is invalid or corrupted.',
  'error.network':
    "The route data couldn't be downloaded. Check your connection and try again.",
  'error.unknown': 'Something went wrong while loading this route.',
  'error.catalog': "The route catalog couldn't be loaded.",
  'error.retry': 'Try again',

  'names.unnamedStop': 'Unnamed stop',
  'names.unknownAgency': 'Unknown agency',
  'names.notAvailable': 'N/A',

  'common.close': 'Close',
  'common.loading': 'Loading…',
} as const

const my: Record<keyof typeof en, string> = {
  'app.title': 'YBS လမ်းကြောင်း ရှာဖွေရေး',
  'app.subtitle': 'ရန်ကုန် ဘတ်စ်ကားလိုင်း လမ်းကြောင်း၊ မှတ်တိုင်နှင့် ခြေရာခံခြင်း',
  'app.searchPlaceholder': 'လိုင်းနံပါတ်၊ လိုင်းအမည် သို့မဟုတ် အေဂျင်စီ ရှာရန်…',
  'app.searchLabel': 'YBS လိုင်းများ ရှာရန်',
  'app.searchClear': 'ရှာဖွေမှု ရှင်းရန်',
  'app.searchHint': 'ရှာရန် / ကို နှိပ်ပါ',
  'app.languageLabel': 'ဘာသာစကား',
  'app.routesCount': 'လိုင်း {count} ခု',
  'app.routeCountOne': 'လိုင်း ၁ ခု',
  'app.staticBadge': 'ပုံသေဒေတာ',
  'app.demoBadge': 'သရုပ်ပြ မောင်းနှင်မှု',
  'app.liveBadge': 'တိုက်ရိုက် GPS',

  'tabs.label': 'အချက်အလက် အကန့်များ',
  'tabs.routes': 'လိုင်းများ',
  'tabs.stops': 'မှတ်တိုင်များ',
  'tabs.info': 'လမ်းကြောင်း အချက်အလက်',
  'tabs.bus': 'ဘတ်စ်ကား',

  'tabs.search': 'မှတ်တိုင် ရှာရန်',
  'tabs.journey': 'ခရီး',

  'journey.eyebrow': 'တိုက်ရိုက် ခရီးခြေရာခံမှု',
  'journey.title': 'ခရီး စီစဉ်ရန်',
  'journey.liveTracking': 'တိုက်ရိုက် တည်နေရာ',
  'journey.realGpsNote':
    'သင့် GPS တည်နေရာအစစ်ကို လိုက်ကြည့်နေသည်။ ဆုံးမှတ်တိုင်မရောက်မှ အသိပေးမည်။',
  'journey.offRoute':
    'ဘတ်စ်ကားလမ်းကြောင်းအနက်မှ ဝေးကွာနေသည် — မှတ်တိုင်အရေအတွက်သည် ခန့်မှန်းသာ ဖြစ်နိုင်သည်။',
  'journey.simNote':
    'YBS လမ်းကြောင်းအစစ်အတိုင်း သရုပ်ပြခရီး — GPS တည်နေရာနှင့် သီးခြားဖြစ်သည်။',
  'journey.pickDestination':
    'သင့်ဆုံးမှတ်တိုင် သတ်မှတ်ရန် မြေပုံပေါ်မှ မှတ်တိုင်တစ်ခုကို နှိပ်ပါ',
  'journey.nearbyTitle': 'သင့်အနီးရှိ မှတ်တိုင်များ',
  'journey.nearbySubtitle':
    'သွားလိုသော မှတ်တိုင်ကို နှိပ်ပါ။ ၎င်းမှတ်တိုင်သို့ ရောက်သော ဘတ်စ်ကားများ ပါဝင်သည်။',
  'journey.nearestStopHere': 'သင့်အနီးဆုံး မှတ်တိုင်',
  'journey.destination': 'ဆုံးမှတ်တိုင်',
  'journey.cancelDestination': 'ဆုံးမှတ်တိုင် ပြောင်းရန်',
  'journey.planning': 'YBS ဘတ်စ်ကားများ ရှာဖွေနေသည်…',
  'journey.optionsTitle': 'ရရှိနိုင်သော YBS ဘတ်စ်ကားများ',
  'journey.noOptions':
    'သင့်တည်နေရာအနီးမှ ဤဆုံးမှတ်တိုင်သို့ ရောက်သော YBS ဘတ်စ်ကား မတွေ့ပါ။ လမ်းကြောင်းပေါ်ရှိ မှတ်တိုင်အနီးသို့ ပိုနီးကပ်အောင် ကြိုးစားပါ။',
  'journey.optionsError': 'ဘတ်စ်ကား ရှာဖွေမှု မအောင်မြင်ပါ။ ထပ်ကြိုးစားပါ။',
  'journey.boarding': 'စီးရမည့် မှတ်တိုင်',
  'journey.destinationStop': 'ဆင်းရမည့် မှတ်တိုင်',
  'journey.stopsBetween': 'မှတ်တိုင် {count} ခု',
  'journey.oneStopBetween': 'မှတ်တိုင် ၁ ခု',
  'journey.walkTo': 'စီးရမည့်မှတ်တိုင်သို့ {distance} သို့ လမ်းလျှောက်ပါ',
  'journey.fromStart': 'လမ်းကြောင်းအစမှ စတင်သည် (အနီးအနား မှတ်တိုင် မတွေ့ပါ)',
  'journey.start': 'ခရီး စတင်ရန်',
  'journey.simulateTest': 'စမ်းသပ်ရန် (သရုပ်ပြ)',
  'journey.pause': 'ရပ်ရန်',
  'journey.resume': 'ဆက်လုပ်ရန်',
  'journey.restart': 'ပြန်စရန်',
  'journey.end': 'ခရီး အဆုံးသတ်ရန်',
  'journey.currentStop': 'လက်ရှိ မှတ်တိုင်',
  'journey.nextStop': 'နောက်မှတ်တိုင်',
  'journey.remainingStops': 'ကျန်မှတ်တိုင်များ',
  'journey.remainingDistance': 'ဆုံးမှတ်တိုင်သို့ အကွာအဝေး',
  'journey.progress': 'ခရီး တိုးတက်မှု',
  'journey.destinationHint':
    '"သင့်အနီးရှိ မှတ်တိုင်များ" popup မှ ရွေးပါ သို့မဟုတ် မြေပုံပေါ်မှ မှတ်တိုင်ကို နှိပ်ပါ။',
  'journey.locationFirstHint':
    'ကျွန်ုပ်၏ တည်နေရာကို ဦးစွာ ဖွင့်ပါ — အနီးရှိ မှတ်တိုင်များ အလိုအလျောက် ပေါ်လာမည်။',
  'journey.nearbyCount': 'အနီးရှိ မှတ်တိုင် {count} ခု',
  'journey.nearestStops': 'အနီးဆုံး မှတ်တိုင်များ',
  'journey.noLocation':
    'တည်နေရာ ပိတ်ထားသည် — လမ်းကြောင်းအစမှ ဘတ်စ်ကားများကို တွက်ချက်ပေးသည်။',
  'journey.alertTitle': 'မှတ်တိုင်ဆင်းရန် အသင့်ပြင်ပါ',
  'journey.alertMessage': 'မှတ်တိုင်ဆင်းရန် အသင့်ပြင်ပါ။',
  'journey.arrivedTitle': 'သင့်မှတ်တိုင်သို့ ရောက်ရှိပါပြီ',
  'journey.arrivedMessage': 'သင့်ရွေးချယ်ထားသော မှတ်တိုင်သို့ ရောက်ရှိပါပြီ။',
  'journey.dismiss': 'ပိတ်ရန်',

  'nav.recenter': 'တည်နေရာကို ပြန်တူစေရန်',
  'nav.exit': 'လမ်းညွှန်မှ ထွက်ရန်',
  'nav.endNavigation': 'အဆုံးသတ်ရန်',
  'nav.done': 'ရပြီ',

  'stopsPanel.label': 'မှတ်တိုင် အကန့်များ',
  'stopsPanel.list': 'မှတ်တိုင်များ',
  'stopsPanel.find': 'မှတ်တိုင် ရှာရန်',

  'stopSearch.title': 'မှတ်တိုင် ရှာဖွေမှု · YBS အားလုံး',
  'stopSearch.subtitle':
    'မှတ်တိုင် သို့မဟုတ် လမ်းအမည် (အင်္ဂလိပ် / မြန်မာ) ဖြင့် ရှာပြီး ထိုမှတ်တိုင်သို့ ရောက်သော ဘတ်စ်ကားလိုင်းများကို ကြည့်နိုင်သည်။',
  'stopSearch.placeholder': 'မှတ်တိုင် သို့မဟုတ် လမ်းအမည်…',
  'stopSearch.label': 'YBS လိုင်းအားလုံးတွင် မှတ်တိုင်ရှာရန်',
  'stopSearch.clear': 'ရှာဖွေမှု ရှင်းရန်',
  'stopSearch.building': 'မှတ်တိုင် စာရင်းပြုစုနေသည်…',
  'stopSearch.buildingHint':
    'တစ်ကြိမ်တည်း ရှာဖွေသည် — လိုင်းဖိုင်အားလုံး စစ်ဆေးပြီးပါက နောက်ရှာဖွေမှုများ ချက်ချင်းရမည်။',
  'stopSearch.minChars': 'အနည်းဆုံး စာလုံး ၂ လုံး ရိုက်ထည့်ပါ။',
  'stopSearch.idleTitle': 'မှတ်တိုင်အမည် ရိုက်ထည့်ပါ',
  'stopSearch.idleBody':
    'ရလဒ်တွင် ထိုမှတ်တိုင်သို့ ရောက်သော YBS လိုင်းအားလုံး ပြသမည် — နံပါတ်ကို နှိပ်၍ လိုင်းဖွင့်ပါ။',
  'stopSearch.emptyTitle': 'မှတ်တိုင် မတွေ့ပါ',
  'stopSearch.emptyBody':
    'စာလုံးနည်းနည်း၊ အသုံးအနှုန်း အခြား၊ သို့မဟုတ် မြန်မာအမည်ဖြင့် ထပ်ကြိုးစားပါ။',
  'stopSearch.results': 'မှတ်တိုင် {count} ခု တွေ့ရှိသည်',
  'stopSearch.busChipAria': 'YBS {number} လိုင်းကို ဖွင့်ရန်',
  'stopSearch.showAll': 'အားလုံး',
  'stopSearch.showLess': 'လျှော့ပြ',

  'map.streetsToggle': 'လမ်းအတိုင်း လိုက်ပြရန်',
  'map.streetsOn': 'လမ်းအတိုင်း လိုက်ပြနေသည်',
  'map.streetsLoading': 'လမ်းအနိမ့်ပုံ ရယူနေသည်…',
  'map.streetsFallback': 'မျဉ်းဖြောင့် (လမ်းဒေတာ မရပါ)',
  'map.fullscreen': 'မြေပုံ အပြည့်အဝ',
  'map.exitFullscreen': 'မြေပုံ အပြည့်အဝမှ ထွက်ရန်',

  'selector.eyebrow': 'ရန်ကုန် ဘတ်စ်ကားကွန်ရက်',
  'selector.title': 'YBS လိုင်း ရွေးပါ',
  'selector.showing': '{total} ခုအနက် {shown} ခု ပြနေသည်',
  'selector.loading': 'လိုင်းများ ရယူနေသည်…',
  'selector.emptyTitle': 'လိုင်း မတွေ့ပါ',
  'selector.emptyBody':
    'လမ်းကြောင်း စာရင်း ဗလာဖြစ်နေသည်။ YBS-Bus-Data ဖိုလ်ဒါ ရှိမရှိ စစ်ဆေးပါ။',
  'selector.noMatchTitle': 'ကိုက်ညီသော လိုင်း မရှိပါ',
  'selector.noMatchBody':
    '36 ကဲ့သို့ နံပါတ် သို့မဟုတ် လိုင်း/အေဂျင်စီ အမည်ဖြင့် ကြိုးစားပါ။',
  'selector.degraded':
    'လမ်းကြောင်း စာရင်းကို မရယူနိုင်ပါ။ ဒေသတွင်း ဒေတာဖိုင်များမှ တွေ့ရှိသော လိုင်းများကို ပြသနေသည်။',
  'selector.retry': 'ထပ်ကြိုးစားရန်',
  'selector.errorTitle': 'လိုင်းများ မရယူနိုင်ပါ',
  'selector.chipAria': 'YBS လိုင်း {name} ကို ရွေးရန်',

  'route.stops': 'မှတ်တိုင် {count} ခု',
  'route.start': 'စတင်မှတ်',
  'route.end': 'ဆုံးမှတ်',
  'route.agency': 'အေဂျင်စီ',
  'route.payment': 'QR ငွေပေးချေမှု',
  'route.paymentSupported': 'အသုံးပြုနိုင်သည်',
  'route.paymentUnavailable': 'မရနိုင်ပါ',
  'route.type': 'လမ်းကြောင်း အမျိုးအစား',
  'route.distance': 'လမ်းကြောင်း အရှည်',
  'route.distanceNote':
    'မှတ်တိုင်များကြား မျဉ်းဖြောင့်အကွာအဝေးဖြင့် တွက်ချက်ထားသည် — လမ်းအရှည်စစ်စစ်က ပိုရှည်နိုင်သည်။',
  'route.infoTitle': 'လမ်းကြောင်း အချက်အလက်',
  'route.direction': 'ဦးတည်ချက်',
  'route.oneWayNote':
    'မှတ်တိုင်များသည် ဒေတာထဲရှိ သွားလာသည့် အစဉ်အတိုင်း ဖြစ်သည်။ အသွားအပြန်ဖိုင်များတွင် ပြန်လာသည့်အပိုင်းလည်း ပါဝင်သည်။',
  'route.roundTrip': 'အသွားအပြန်',
  'route.loopNote':
    'ဤလမ်းကြောင်းသည် အသွားအပြန် ဖြစ်သည် — ဆုံးမှတ်သို့ ရောက်ပြီးနောက် စတင်မှတ်သို့ ပြန်လာသည်။',
  'route.dataSource': 'ဒေတာ အရင်းအမြစ်',
  'route.dataSourceNote':
    'ပုံသေ လမ်းကြောင်းဒေတာ — ယာဉ်တည်နေရာ တိုက်ရိုက် မဟုတ်ပါ။',
  'route.warnings': 'ဒေတာ သတိပြုချက် ({count})',
  'route.loading': 'လမ်းကြောင်း ရယူနေသည်…',
  'route.emptyTitle': 'လိုင်းတစ်ခု ရွေးပါ',
  'route.emptyBody':
    'လမ်းကြောင်း၊ မှတ်တိုင်များနှင့် အချက်အလက်များ ကြည့်ရန် YBS လိုင်းနံပါတ် ရွေးပါ။',
  'route.busStatus': 'ဘတ်စ်ကား အခြေအနေ',
  'route.nextStop': 'နောက်မှတ်တိုင်',
  'route.noNextStop': 'ဆုံးမှတ်',
  'route.noBusFix': 'ဘတ်စ်ကား တိုက်ရိုက်ဒေတာ မရှိ',

  'stops.title': 'မှတ်တိုင်များ',
  'stops.count': 'မှတ်တိုင် {count} ခု',
  'stops.filterPlaceholder': 'မှတ်တိုင် စစ်ထုတ်ရန်…',
  'stops.filterLabel': 'မှတ်တိုင်စာရင်း စစ်ထုတ်ရန်',
  'stops.emptyTitle': 'ပြသရန် မှတ်တိုင် မရှိပါ',
  'stops.emptyBody': 'မှတ်တိုင်များ ကြည့်ရန် လိုင်းတစ်ခု ရွေးပါ။',
  'stops.noMatch': '“{query}” နှင့် ကိုက်ညီသော မှတ်တိုင် မရှိပါ။',
  'stops.startBadge': 'စတင်',
  'stops.endBadge': 'ဆုံး',
  'stops.destinationBadge': 'ဆုံးမှတ်',
  'stops.stopBadge': 'မှတ်တိုင် {n}',
  'stops.loading': 'မှတ်တိုင်များ ရယူနေသည်…',
  'stops.selectAria': 'မှတ်တိုင် {n}၊ {name} ကို မြေပုံပေါ် ပြရန်',

  'bus.title': 'လက်ရှိ ဘတ်စ်ကား',
  'bus.statusLabel': 'ခြေရာခံ အခြေအနေ',
  'bus.status.unavailable': 'တိုက်ရိုက်ဒေတာ မရှိ',
  'bus.status.simulated': 'သရုပ်ပြ',
  'bus.status.live': 'တိုက်ရိုက် GPS',
  'bus.status.connecting': 'ချိတ်ဆက်နေသည်',
  'bus.status.paused': 'ရပ်ထားသည်',
  'bus.status.error': 'ဒေတာ ချို့ယွင်းမှု',
  'bus.emptyTitle': 'ဘတ်စ်ကား တိုက်ရိုက်တည်နေရာ မရှိ',
  'bus.emptyBody':
    'YBS ဒေတာတွင် လမ်းကြောင်းနှင့် မှတ်တိုင်ကိုဩဒိနိတ်များသာ ပါဝင်ပြီး တိုက်ရိုက် GPS မပါပါ။ GPS ဒေတာချိတ်ဆက်ပါ သို့မဟုတ် အောက်တွင် သရုပ်ပြမောင်းနှင်မှု စမ်းပါ။',
  'bus.startDemo': 'သရုပ်ပြမောင်းနှင်မှု စတင်ရန်',
  'bus.pause': 'ရပ်ရန်',
  'bus.resume': 'ဆက်လုပ်ရန်',
  'bus.stop': 'ရပ်ရန်',
  'bus.restart': 'ပြန်စရန်',
  'bus.speed': 'သရုပ်ပြ အမြန်နှုန်း',
  'bus.speedOption': '×{value}',
  'bus.demoNote':
    'ဤသည် သရုပ်ပြရန် လမ်းကြောင်းအတိုင်း ရွှေ့ပြနေသော ဘတ်စ်ကားသာ ဖြစ်ပြီး ယာဉ်အစစ် မဟုတ်ပါ။',
  'bus.liveNote': 'တိုက်ရိုက် GPS ကိုဩဒိနိတ်များ လက်ခံနေသည်။',
  'bus.notConfigured': 'တိုက်ရိုက် GPS ဒေတာ မသတ်မှတ်ထားပါ',
  'bus.configureHint':
    'တိုက်ရိုက် GPS ကိုဩဒိနိတ်များ ရယူရန် VITE_YBS_BUS_WS_URL (WebSocket) သို့မဟုတ် VITE_YBS_BUS_API_URL (HTTP polling) ကို သတ်မှတ်ပါ။',
  'bus.connectLive': 'တိုက်ရိုက်ဒေတာ ချိတ်ဆက်ရန်',
  'bus.lat': 'လတ္တီတွဒ်',
  'bus.lng': 'လောင်ဂျီတွဒ်',
  'bus.nearest': 'အနီးဆုံး မှတ်တိုင်',
  'bus.next': 'နောက်မှတ်တိုင်',
  'bus.toNext': 'နောက်မှတ်တိုင်သို့',
  'bus.progress': 'လမ်းကြောင်း တိုးတက်မှု',
  'bus.updated': 'နောက်ဆုံးရယူချိန် {time}',
  'bus.atTerminus': 'ဘတ်စ်ကားသည် ဆုံးမှတ်သို့ ရောက်ရှိပါပြီ။',
  'bus.stale':
    '၄၅ စက္ကန့်ကျော် အပ်ဒိတ်မရှိ — တိုက်ရိုက်အချက်ပြမှု နောက်ကျနေနိုင်သည်။',
  'bus.errorTitle': 'တိုက်ရိုက်ဒေတာ ပြဿနာ',
  'bus.heading': 'ဦးတည်ချက်',
  'bus.speedLabel': 'အမြန်နှုန်း',
  'bus.accuracyLabel': 'တိကျမှု',
  'bus.speedValue': '{value} ကီလိုမီတာ/နာရီ',
  'bus.sourceSimulated': 'သရုပ်ပြ ယာဉ်',
  'bus.sourceLive': 'တိုက်ရိုက် ယာဉ်',
  'bus.userLocation': 'ကျွန်ုပ်၏ တည်နေရာ',
  'bus.showMyLocation': 'ကျွန်ုပ်၏ တည်နေရာ ပြရန်',
  'bus.stopMyLocation': 'ကျွန်ုပ်၏ တည်နေရာ ဖျောက်ရန်',
  'bus.locationDenied':
    'တည်နေရာ ခွင့်ပြုချက် ပယ်ခံရသည်။ သင့်တည်နေရာ ကြည့်ရန် ဘရောက်ဇာ ဆက်တင်တွင် ခွင့်ပြုပါ။',
  'bus.locationUnavailable': 'ဤဘရောက်ဇာတွင် ဘူမိတည်နေရာ မရနိုင်ပါ။',
  'bus.locationError': 'သင့်တည်နေရာ မရယူနိုင်ပါ။ ထပ်ကြိုးစားပါ။',
  'bus.locating': 'တည်နေရာ ရှာနေသည်…',
  'bus.accuracy': 'တိကျမှု ±{value}',
  'bus.offRoute': 'လမ်းကြောင်းမှ {distance} ကွာဝေးသည်',
  'bus.noRoute': 'ဘတ်စ်ကား ခြေရာခံရန် လိုင်းတစ်ခု ရွေးပါ။',

  'map.fitRoute': 'လမ်းကြောင်း ကိုက်ညှိရန်',
  'map.myLocation': 'ကျွန်ုပ်၏ တည်နေရာ',
  'map.legend': 'အညွှန်း',
  'map.legendStart': 'စတင်',
  'map.legendEnd': 'ဆုံး',
  'map.legendStop': 'မှတ်တိုင်',
  'map.legendBus': 'ဘတ်စ်ကား',
  'map.legendYou': 'သင်',
  'map.emptyTitle': 'စတင်ရန် YBS လိုင်း ရွေးပါ',
  'map.emptyBody':
    'ရွေးချယ်ထားသော လမ်းကြောင်း၊ မှတ်တိုင်များနှင့် ဦးတည်ချက်ကို ဤနေရာတွင် ပြပါမည်။',
  'map.tileError': 'မြေပုံ တိုက်များ မရယူနိုင်ပါ။ အင်တာနက် ချိတ်ဆက်မှု စစ်ဆေးပါ။',
  'map.stopPopupSequence': 'မှတ်တိုင် {total} ခုအနက် {n}',
  'map.youPopupTitle': 'သင့်တည်နေရာ',

  'error.notFound': 'လမ်းကြောင်း ဖိုင် မတွေ့ပါ။',
  'error.invalid': 'လမ်းကြောင်း ဖိုင် မမှန်ကန်ပါ သို့မဟုတ် ပျက်စီးနေသည်။',
  'error.network':
    'လမ်းကြောင်းဒေတာ မရယူနိုင်ပါ။ ချိတ်ဆက်မှု စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။',
  'error.unknown': 'ဤလမ်းကြောင်းကို ရယူစဉ် အမှားတစ်ခု ဖြစ်ပေါ်ခဲ့သည်။',
  'error.catalog': 'လမ်းကြောင်း စာရင်း မရယူနိုင်ပါ။',
  'error.retry': 'ထပ်ကြိုးစားရန်',

  'names.unnamedStop': 'အမည်မသိ မှတ်တိုင်',
  'names.unknownAgency': 'အမည်မသိ အေဂျင်စီ',
  'names.notAvailable': 'မရှိ',

  'common.close': 'ပိတ်ရန်',
  'common.loading': 'ရယူနေသည်…',
}

export const messages = { en, my } as const

export type TranslationKey = keyof typeof en

export function translate(
  lang: Lang,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const table = messages[lang]
  const template = table[key] ?? messages.en[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match: string, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}
