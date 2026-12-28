// The usernames nobody can pick. A username is in the address of every app of its owner (`<app>--<user>`),
// so these are the names that would speak for Handroll, or for a company that phishing pages imitate. Read only when a
// name is chosen: an account that has one of them keeps it. Not in src/host.ts, which the super app's bundle includes.

const names = (list: string) => list.trim().split(/\s+/);

const RESERVED: ReadonlySet<string> = new Set(
  names(`
    api mcp preview public stg www
    coflounder
    abuse account accounts admin administrator alert alerts auth bank banking billing compliance contact
    customer customercare customerservice helpdesk help hostmaster info invoice legal login logon mail moderator noreply
    notification notifications oauth official operator owner passkey password pay payment payments postmaster privacy
    recover recovery refund refunds safety secure security service services signin signup staff support sysadmin
    passwordreset police system team terms trustandsafety unlock update updates verification verified verify wallet webmaster

    americanexpress amex bankofamerica barclays bbva bmo bnpparibas caixa caixabank capitalone cibc citi citibank
    citigroup citizensbank commbank commerzbank commonwealthbank creditagricole creditmutuel creditsuisse deutschebank
    discovercard fidelity goldmansachs hdfc hdfcbank hsbc icici icicibank intesasanpaolo itau jpmorgan jpmorganchase
    lloyds lloydsbank monzo nab nationwide natwest navyfederal nubank pnc pncbank postbank rabobank rbc revolut
    charlesschwab scotiabank societegenerale sparkasse starlingbank statebank tdbank truist ubs unicredit usaa usbank vanguard
    volksbank wellsfargo westpac

    equifax experian keybank transunion turbotax

    adyen affirm afterpay alipay applepay bizum cashapp gcash googlepay klarna mastercard mercadopago moneygram mpesa
    paypal payoneer paysafe paysafecard paytm phonepe quickbooks intuit samsungpay skrill stripe squareup venmo visa westernunion
    worldpay zelle

    adobe aol apple appleid applestore att bitwarden cloudflare comcast discord docusign dropbox facebook fastmail github gitlab gmail gmx
    google googlemail hotmail icloud instagram lastpass linkedin mailru meta mcafee microsoft microsoft365 office365 okta
    onedrive onepassword outlook proton protonmail sharepoint snapchat telegram tiktok twitter verizon
    webde wechat whatsapp xfinity yahoo yandex zoho zoom

    aramex auspost australiapost bpost canadapost chronopost colissimo correos deutschepost dhl dpd evri fedex gls
    inpost laposte mondialrelay ontrac parcelforce postnl postnord purolator royalmail singpost swisspost tnt ups
    usps

    alibaba aliexpress amazon amazonprime bestbuy carrefour costco ebay etsy flipkart homedepot ikea lidl mediamarkt
    mercadolibre mercadolivre rakuten shein shopify temu tesco walmart zalando

    binance bitcoin bitfinex bitget bitpay bitstamp blockchain bybit coinbase cryptocom ethereum etoro kraken kucoin
    metamask okx opensea robinhood tether trezor trustwallet uniswap

    bnp bofa cap1 dkb ingdiba ingdirect lcl n26 rbs sbi tsb anz cba

    activision battlenet crunchyroll deezer disney disneyplus epicgames fortnite hbomax hulu minecraft netflix nintendo
    onlyfans paramountplus patreon pinterest playstation primevideo quora reddit riotgames roblox rockstargames soundcloud
    spotify steam steampowered substack ticketmaster tinder tumblr twitch ubisoft wikipedia xbox youtube

    aadhaar aeat agenciatributaria agenziaentrate ameli ato belastingdienst canadarevenue centrelink cra dhs digid dmv dvla
    dwp europol ezpass fbi finanzamt gov govbr government govuk healthcaregov hmrc impots incometax inps interpol
    irs medicaid medicare mygov nhs receitafederal seguridadsocial skatteverket socialsecurity ssa studentaid tsa uidai
    urssaf uscis uspostalservice

    airtel bellcanada boostmobile bouyguestelecom centurylink deutschetelekom docomo jio kpn mintmobile movistar o2 optus
    rogerswireless sfr softbank swisscom telcel telecomitalia telefonica telekom telenor telia telstra telus tmobile
    uscellular virginmedia virginmobile vodafone ziggo

    agoda airbnb aircanada airfrance airindia americanairlines amtrak booking britishairways deliveroo deutschebahn doordash
    easyjet emirates eurostar expedia grubhub hotelscom instacart jetblue klm lufthansa lyft qantas qatarairways renfe
    ryanair skyscanner sncf trainline trenitalia tripadvisor trivago turkishairlines uber ubereats vrbo westjet

    aetna allianz allstate aok axa bluecross blueshield bupa cigna cvs expressscripts geico generali goodrx humana
    kaiserpermanente libertymutual mapfre medibank metlife mychart optum prudential statefarm unitedhealth
    unitedhealthcare walgreens

    anthropic chatgpt cohere copilot deepmind deepseek grok huggingface midjourney mistral openai perplexity
    xai
  `),
);

/** Companies whose name is also a person's or a plain word. Alone it stays free; with one of `JOINED` it can only mean the company. */
const PEOPLE_TOO: ReadonlySet<string> = new Set(
  names(`
    aldi ally anthem aviva axis boa chase chime claro claude delta elster gemini halifax hermes hertz hilton hyatt indigo kaiser ledger marcus marriott messenger
    nike norton orange otto phantom progressive santander schwab slack solana sora southwest spectrum target united wells wise zurich
  `),
);

/** What a page that imitates a company puts before or after its name. */
const JOINED = names(`
  account accounts admin ai airlines alert alerts app bank banking billing care com customer games help helpdesk hq login mail official
  online pay payment payments refund refunds reset secure security service services signin staff support team tv update updates
  verify wallet
`);

const isCompany = (name: string) => RESERVED.has(name) || PEOPLE_TOO.has(name);

/** Whether nobody can pick `name`: it holds Handroll's own, is reserved, or is a reserved name or a company's with one of `JOINED` before or after it. */
export const isReservedName = (name: string) =>
  name.includes('handroll') ||
  RESERVED.has(name) ||
  JOINED.some((word) => (name.startsWith(word) && isCompany(name.slice(word.length))) || (name.endsWith(word) && isCompany(name.slice(0, -word.length))));
