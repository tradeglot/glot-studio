//+------------------------------------------------------------------+
//| GlotSignal: shows the signals of your own TradeGlot bots in MT5   |
//|                                                                   |
//| Asks TradeGlot over HTTPS (POST <server>/link/v1/signals, header  |
//| X-Link-Key) for signals and shows each one as an alert and, when  |
//| you turned it on in MT5, as a notice in the MT5 app on your       |
//| phone. You decide and enter yourself: this EA has no order        |
//| function, reads nothing about your account and sends nothing      |
//| about it. Wire format: README.md ("Message format").              |
//+------------------------------------------------------------------+
#property copyright "TradeGlot contributors, Apache License 2.0"
#property version   "1.00"
#property description "Shows the signals of your own TradeGlot bots as MT5 alerts and phone notices. Places no orders."

input string InpServerUrl = "https://mcp.tradeglot.com"; // TradeGlot server, HTTPS, no trailing /
input string InpLinkKey   = "";    // Terminal key from TradeGlot > Account > Connections (tgl_...), or load the preset
input bool   InpPopup     = true;  // Show an alert window with sound in this terminal
input bool   InpPhone     = true;  // Also send to the MT5 app on your phone (Tools > Options > Notifications)

#define EA_VERSION "1.00"
#define ASK_MS     30000 // the server answers when there is news, or after about 20 seconds
#define MAX_NOTICE 255   // MetaTrader's limit for a phone notice

string g_url = "";
string g_after = "";     // where to go on reading; kept when the chart's timeframe changes
ulong  g_nextAsk = 0;
string g_last = "none yet";
string g_lastWarn = "";

string JsonString(const string s)
  {
   string r = s;
   StringReplace(r, "\\", "\\\\");
   StringReplace(r, "\"", "\\\"");
   return "\"" + r + "\"";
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
   Comment("GlotSignal ", EA_VERSION, " (signals only, no orders): ", msg, "\nLast signal: ", g_last);
   if(warn && msg != g_lastWarn)
      Print("GlotSignal: ", msg);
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
     { Print("GlotSignal: InpServerUrl must start with https://"); return INIT_PARAMETERS_INCORRECT; }
   if(StringFind(InpLinkKey, "tgl_") != 0)
     { Print("GlotSignal: set InpLinkKey to the terminal key from TradeGlot (Account, Connections), or load its preset."); return INIT_PARAMETERS_INCORRECT; }
   if(InpPhone && !PhoneReady())
      Print("GlotSignal: phone notices are off. Enter your MetaQuotes ID in Tools > Options > Notifications to get them.");
   g_nextAsk = 0;
   EventSetTimer(1);
   Status("connecting...", false);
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
   if(GetTickCount64() < g_nextAsk)
      return;
   int wait = Ask();
   g_nextAsk = GetTickCount64() + (ulong)MathMin(MathMax(wait, 1), 3600) * 1000;
  }

bool PhoneReady()
  {
   return TerminalInfoInteger(TERMINAL_NOTIFICATIONS_ENABLED) && TerminalInfoInteger(TERMINAL_MQID);
  }

//--- One notice, shown as it came. Nothing in it is read to act on.
void Tell(const string text)
  {
   if(text == "")
      return;
   Print("GlotSignal: ", text);
   if(InpPopup)
      Alert(text);
   if(InpPhone && PhoneReady())
     {
      ResetLastError();
      if(!SendNotification(StringSubstr(text, 0, MAX_NOTICE)))
         Print("GlotSignal: the phone notice was not sent (error ", GetLastError(), ").");
      Sleep(600);   // MetaTrader allows two phone notices a second
     }
  }

//--- The answer's lines: "after <place>", then "signal <text>" or "hello <text>". Others are ignored.
void ReadLines(const string answer)
  {
   string lines[];
   int n = StringSplit(answer, '\n', lines);
   string after = "";
   for(int i = 0; i < n; i++)
     {
      string line = lines[i];
      StringTrimRight(line);
      if(StringFind(line, "after ") == 0)
         after = StringSubstr(line, 6);
      else if(StringFind(line, "hello ") == 0)
         Tell(StringSubstr(line, 6));
      else if(StringFind(line, "signal ") == 0)
        {
         g_last = TimeToString(TimeLocal(), TIME_DATE | TIME_MINUTES) + "  " + StringSubstr(line, 7);
         Tell(StringSubstr(line, 7));
        }
     }
   if(after != "")
      g_after = after;
  }

//--- The whole number after "next_sec": in a refusal, or `fallback`.
int NextSec(const string answer, const int fallback)
  {
   int at = StringFind(answer, "\"next_sec\":");
   if(at < 0)
      return fallback;
   long v = StringToInteger(StringSubstr(answer, at + 11, 6));
   return v > 0 ? (int)v : fallback;
  }

//--- One HTTPS POST that waits for news. Returns the seconds to wait before the next one.
int Ask()
  {
   string lang = TerminalInfoString(TERMINAL_LANGUAGE) == "Vietnamese" ? "vi" : "en";
   string body = "{\"v\":\"" + EA_VERSION + "\",\"after\":" + JsonString(g_after) + ",\"lang\":\"" + lang + "\"}";
   char data[];
   char result[];
   string resultHeaders;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(data, (int)MathMax(len - 1, 0)); // drop the terminating zero
   string headers = "Content-Type: application/json\r\nX-Link-Key: " + InpLinkKey + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", g_url + "/link/v1/signals", headers, ASK_MS, data, result, resultHeaders);
   if(IsStopped())
      return 1;
   if(code == -1)
     {
      int err = GetLastError();
      if(err == 4014)
         Status("allow WebRequest in Tools > Options > Expert Advisors for " + g_url, true);
      else
         Status("no answer from TradeGlot (error " + IntegerToString(err) + "), trying again.", true);
      return 5;
     }
   string answer = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   if(code == 200)
     {
      ReadLines(answer);
      Status("connected, waiting for signals.", false);
      return 1;
     }
   if(code == 401)
      Status("the terminal key is not valid or was removed. Make a new one in TradeGlot, Account, Connections.", true);
   else
      Status("TradeGlot answered " + IntegerToString(code) + ", trying again.", true);
   return NextSec(answer, 30);
  }
//+------------------------------------------------------------------+
