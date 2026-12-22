//+------------------------------------------------------------------+
//| GlotLink: links your own MT5 account to TradeGlot, read only      |
//|                                                                   |
//| Sends balance, equity, margin, open positions and their quotes to |
//| TradeGlot over HTTPS (POST <server>/link/v1/push, header          |
//| X-Link-Key). It opens, changes and closes no order or position    |
//| and changes no setting. Of the answer it reads only how many      |
//| seconds to wait. It never sends your name, your password or your  |
//| full login number. Wire format: README.md ("Message format").     |
//+------------------------------------------------------------------+
#property copyright "TradeGlot contributors, Apache License 2.0"
#property version   "1.00"
#property description "Links this MT5 account to TradeGlot, read only: balance, equity and open positions. Places no orders."

input string InpServerUrl = "https://mcp.tradeglot.com"; // TradeGlot server, HTTPS, no trailing /
input string InpLinkKey   = "";  // Terminal key from TradeGlot > Account > Connections (tgl_...), or load the preset
input int    InpPushSec   = 10;  // Seconds between updates (at least 5); the server may ask for more

#define EA_VERSION    "1.00"
#define MAX_POSITIONS 200
#define MAX_QUOTES    20

string g_url = "";
ulong  g_nextPush = 0;
bool   g_connected = false;
string g_lastWarn = "";

string JsonString(const string s)
  {
   string r = s;
   StringReplace(r, "\\", "\\\\");
   StringReplace(r, "\"", "\\\"");
   StringReplace(r, "\r", " ");
   StringReplace(r, "\n", " ");
   StringReplace(r, "\t", " ");
   return "\"" + r + "\"";
  }

string Num(const double v, const int digits)
  {
   return "\"" + DoubleToString(v, digits) + "\"";
  }

//--- Lots with at least two decimals and no trailing zeros after that.
string Lots(const double v)
  {
   string s = DoubleToString(v, 6);
   int dot = StringFind(s, ".");
   while(StringLen(s) > dot + 3 && StringSubstr(s, StringLen(s) - 1, 1) == "0")
      s = StringSubstr(s, 0, StringLen(s) - 1);
   return "\"" + s + "\"";
  }

bool UrlSafe(const string url)
  {
   if(StringFind(url, "https://") == 0)
      return true;
   return StringFind(url, "http://localhost") == 0 || StringFind(url, "http://127.0.0.1") == 0;
  }

//--- State on the chart, and in the Experts log when it changes.
void Status(const string msg, const bool warn)
  {
   Comment("GlotLink ", EA_VERSION, " (read only): ", msg);
   if(warn && msg != g_lastWarn)
      Print("GlotLink: ", msg);
   g_lastWarn = warn ? msg : "";
  }

int OnInit()
  {
   g_url = InpServerUrl;
   StringTrimLeft(g_url);
   StringTrimRight(g_url);
   while(StringLen(g_url) > 0 && StringSubstr(g_url, StringLen(g_url) - 1, 1) == "/")
      g_url = StringSubstr(g_url, 0, StringLen(g_url) - 1);
   if(!UrlSafe(g_url))
     { Print("GlotLink: InpServerUrl must start with https://"); return INIT_PARAMETERS_INCORRECT; }
   if(StringFind(InpLinkKey, "tgl_") != 0)
     { Print("GlotLink: set InpLinkKey to the terminal key from TradeGlot (Account, Connections), or load its preset."); return INIT_PARAMETERS_INCORRECT; }
   g_nextPush = 0;
   EventSetTimer(1);
   PrintFormat("GlotLink %s: read only, sending to %s. Allow WebRequest for this address.", EA_VERSION, g_url);
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

void OnTick() { }   // all work runs in OnTimer

void OnTimer()
  {
   if(GetTickCount64() < g_nextPush)
      return;
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || AccountInfoInteger(ACCOUNT_LOGIN) == 0)
     {
      Status("the terminal is not connected to the broker.", true);
      Wait(5);
      return;
     }
   Wait(Post(Message()));
  }

void Wait(const int seconds)
  {
   int s = (int)MathMin(MathMax(seconds, 5), 3600);
   g_nextPush = GetTickCount64() + (ulong)s * 1000;
  }

string Mode()
  {
   long m = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(m == ACCOUNT_TRADE_MODE_DEMO)
      return "demo";
   return m == ACCOUNT_TRADE_MODE_CONTEST ? "contest" : "real";
  }

//--- The last four digits only, enough for the owner to tell accounts apart.
string LoginTail()
  {
   string s = IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN));
   return StringLen(s) > 4 ? StringSubstr(s, StringLen(s) - 4) : s;
  }

string Account()
  {
   int d = (int)AccountInfoInteger(ACCOUNT_CURRENCY_DIGITS);
   bool hedging = AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;
   return "{\"login_tail\":" + JsonString(LoginTail())
          + ",\"server\":" + JsonString(AccountInfoString(ACCOUNT_SERVER))
          + ",\"company\":" + JsonString(AccountInfoString(ACCOUNT_COMPANY))
          + ",\"currency\":" + JsonString(AccountInfoString(ACCOUNT_CURRENCY))
          + ",\"mode\":\"" + Mode() + "\""
          + ",\"leverage\":" + IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE))
          + ",\"hedging\":" + (hedging ? "true" : "false")
          + ",\"balance\":" + Num(AccountInfoDouble(ACCOUNT_BALANCE), d)
          + ",\"equity\":" + Num(AccountInfoDouble(ACCOUNT_EQUITY), d)
          + ",\"margin\":" + Num(AccountInfoDouble(ACCOUNT_MARGIN), d)
          + ",\"free_margin\":" + Num(AccountInfoDouble(ACCOUNT_MARGIN_FREE), d)
          + ",\"profit\":" + Num(AccountInfoDouble(ACCOUNT_PROFIT), d) + "}";
  }

void AddSymbol(string &list[], const string sym)
  {
   int n = ArraySize(list);
   for(int i = 0; i < n; i++)
      if(list[i] == sym)
         return;
   if(n >= MAX_QUOTES)
      return;
   ArrayResize(list, n + 1);
   list[n] = sym;
  }

//--- Open positions as a JSON list; their symbols are added to `symbols`.
string Positions(string &symbols[])
  {
   int d = (int)AccountInfoInteger(ACCOUNT_CURRENCY_DIGITS);
   string out = "";
   int sent = 0;
   for(int i = 0; i < PositionsTotal() && sent < MAX_POSITIONS; i++)
     {
      ulong ticket = PositionGetTicket(i);   // also selects the position
      if(ticket == 0)
         continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      AddSymbol(symbols, sym);
      if(sent > 0)
         out += ",";
      out += "{\"ticket\":\"" + IntegerToString((long)ticket) + "\",\"symbol\":" + JsonString(sym)
             + ",\"side\":\"" + (buy ? "buy" : "sell") + "\""
             + ",\"volume\":" + Lots(PositionGetDouble(POSITION_VOLUME))
             + ",\"open_price\":" + Num(PositionGetDouble(POSITION_PRICE_OPEN), digits)
             + ",\"price\":" + Num(PositionGetDouble(POSITION_PRICE_CURRENT), digits)
             + ",\"sl\":" + Num(PositionGetDouble(POSITION_SL), digits)
             + ",\"tp\":" + Num(PositionGetDouble(POSITION_TP), digits)
             + ",\"profit\":" + Num(PositionGetDouble(POSITION_PROFIT), d)
             + ",\"swap\":" + Num(PositionGetDouble(POSITION_SWAP), d)
             + ",\"opened\":" + IntegerToString(PositionGetInteger(POSITION_TIME)) + "}";
      sent++;
     }
   return "[" + out + "]";
  }

string Quotes(const string &symbols[])
  {
   string out = "";
   for(int i = 0; i < ArraySize(symbols); i++)
     {
      MqlTick t;
      if(!SymbolInfoTick(symbols[i], t) || t.bid <= 0 || t.ask <= 0)
         continue;
      int digits = (int)SymbolInfoInteger(symbols[i], SYMBOL_DIGITS);
      if(out != "")
         out += ",";
      out += "{\"symbol\":" + JsonString(symbols[i]) + ",\"bid\":" + Num(t.bid, digits) + ",\"ask\":" + Num(t.ask, digits) + "}";
     }
   return "[" + out + "]";
  }

string Message()
  {
   string symbols[];
   ArrayResize(symbols, 0);
   AddSymbol(symbols, _Symbol);
   string positions = Positions(symbols);
   return "{\"v\":\"" + EA_VERSION + "\",\"server_time\":" + IntegerToString((long)TimeTradeServer())
          + ",\"account\":" + Account()
          + ",\"positions_total\":" + IntegerToString(PositionsTotal())
          + ",\"positions\":" + positions
          + ",\"quotes\":" + Quotes(symbols) + "}";
  }

//--- The whole number after "next_sec": in the answer, or `fallback`. Nothing else is read to act on.
int NextSec(const string answer, const int fallback)
  {
   int at = StringFind(answer, "\"next_sec\":");
   if(at < 0)
      return fallback;
   long v = StringToInteger(StringSubstr(answer, at + 11, 6));
   return v > 0 ? (int)v : fallback;
  }

//--- One HTTPS POST. Returns the seconds to wait before the next one.
int Post(const string body)
  {
   char data[];
   char result[];
   string resultHeaders;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(data, (int)MathMax(len - 1, 0)); // drop the terminating zero
   string headers = "Content-Type: application/json\r\nX-Link-Key: " + InpLinkKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/link/v1/push", headers, 8000, data, result, resultHeaders);
   if(code == -1)
     {
      int err = GetLastError();
      g_connected = false;
      if(err == 4014)
         Status("allow WebRequest in Tools > Options > Expert Advisors for " + g_url, true);
      else
         Status("no answer from TradeGlot (error " + IntegerToString(err) + "), trying again.", true);
      return 15;
     }
   string answer = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   if(code == 200)
     {
      if(!g_connected)
         Print("GlotLink: connected.");
      g_connected = true;
      Status("connected, last sent " + TimeToString(TimeLocal(), TIME_SECONDS) + ".", false);
      return (int)MathMax(NextSec(answer, 10), InpPushSec);
     }
   g_connected = false;
   if(code == 401)
      Status("the terminal key is not valid or was removed. Make a new one in TradeGlot, Account, Connections.", true);
   else if(code == 403)
      Status("only demo accounts can be linked for now. Sign in to a demo account in this terminal.", true);
   else
      Status("TradeGlot answered " + IntegerToString(code) + ", trying again.", true);
   return NextSec(answer, 60);
  }
//+------------------------------------------------------------------+
