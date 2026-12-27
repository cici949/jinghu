(async function(){
  "use strict";
  if (!DATA || !Array.isArray(DATA.stations) || !Array.isArray(DATA.trains)) {
    const notice = document.getElementById("dataNotice");
    if (notice) {
      notice.hidden = false;
      notice.textContent = "时刻包加载失败。请刷新页面，或切换日期后重试。";
    }
    const total = document.getElementById("statTotal");
    if (total) total.textContent = "数据加载失败";
    const detail = document.getElementById("statDetail");
    if (detail) detail.textContent = "请刷新页面或换日期";
    const mobileTotal = document.getElementById("mobileTotal");
    if (mobileTotal) mobileTotal.textContent = "加载失败";
    const mobileDetail = document.getElementById("mobileDetail");
    if (mobileDetail) mobileDetail.textContent = "请刷新或换日期";
    const list = document.getElementById("list");
    if (list) list.hidden = true;
    const board = document.getElementById("nextBoard");
    if (board) board.hidden = true;
    return;
  }
  const STATIONS = DATA.stations;
  const STATION_KM = {"北京南":0,"廊坊":60,"天津南":122,"沧州西":210,"德州东":314,"济南西":406,"泰安":465,"曲阜东":535,"滕州东":591,"枣庄":627,"徐州东":692,"宿州东":760,"蚌埠南":848,"定远":902,"滁州":964,"南京南":1023,"镇江南":1088,"丹阳北":1120,"常州北":1153,"无锡东":1210,"苏州北":1237,"昆山南":1268,"上海虹桥":1318};
  const TRAINS = DATA.trains;
  const TRAIN_TYPE_ORDER = ["G", "T", "K", "D", "C", "S"];
  const sortTrainType = (a, b) => {
    const ia = TRAIN_TYPE_ORDER.indexOf(a);
    const ib = TRAIN_TYPE_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a).localeCompare(String(b));
  };
  const PAGE_TRAIN_TYPES = [...new Set(TRAINS.map((t) => String(t.type || "").trim()).filter(Boolean))].sort(sortTrainType);
  const ALL_TRAIN_TYPES = [...new Set(["G", "D", "C", ...PAGE_TRAIN_TYPES])].sort(sortTrainType);
  const TRAIN_TYPE_SET = new Set(ALL_TRAIN_TYPES);
  const DEFAULT_PREFIX = PAGE_TRAIN_TYPES.includes("G") || !PAGE_TRAIN_TYPES.length ? "G" : PAGE_TRAIN_TYPES[0];
  const STATION_TRAINS = new Map();
  STATIONS.forEach((name) => STATION_TRAINS.set(name, []));
  TRAINS.forEach((train) => {
    const routeStations = Array.isArray(train.routeStations) && train.routeStations.length
      ? new Set(train.routeStations)
      : null;
    (train.timeline || []).forEach((node) => {
      const bucket = STATION_TRAINS.get(node.station);
      if (!bucket) return;
      if (routeStations && !routeStations.has(node.station)) return;
      bucket.push(train);
    });
  });
  const DATA_DATE = DATA.date;
  let DATA_DATES = (Array.isArray(DATA.dates) && DATA.dates.length ? DATA.dates.slice() : [DATA_DATE]).sort();
  let DATA_LATEST = DATA_DATE;

async function refreshDates() {
  try {
    const before = DATA_DATES.join("|") + "|" + DATA_LATEST;
    const r = await fetch("./dates.json", { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    if (Array.isArray(j.dates) && j.dates.length) {
      const keys = j.dates.map((x) => {
        if (typeof x === "string") return x;
        const t = x.tag || "";
        return t.length === 8 ? t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6, 8) : "";
      }).filter(Boolean);
      if (keys.length) {
        DATA_DATES = keys.sort();
        const rawLatest = String(j.latest || "").replace(/-/g, "");
        const latestKey = /^\d{8}$/.test(rawLatest)
          ? `${rawLatest.slice(0, 4)}-${rawLatest.slice(4, 6)}-${rawLatest.slice(6, 8)}`
          : "";
        DATA_LATEST = DATA_DATES.includes(latestKey) ? latestKey : DATA_DATES[DATA_DATES.length - 1];
        return (DATA_DATES.join("|") + "|" + DATA_LATEST) !== before;
      }
    }
  } catch (e) {}
  return false;
}
  const latestDate = () => (DATA_DATES.includes(DATA_LATEST) ? DATA_LATEST : DATA_DATES[DATA_DATES.length - 1] || DATA_DATE);
  const shortDate = (key) => key.slice(5);
  const todayKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const defaultDate = () => (DATA_DATES.includes(DATA_DATE) ? DATA_DATE : latestDate());

  const state = {
    date: defaultDate(),
    station: "南京南",
    direction: new Set(["up", "down"]),
    trainTypes: new Set(ALL_TRAIN_TYPES),
    stopType: new Set(["stop", "pass"]),
    benchmarkFilter: new Set(["great", "benchmark", "non"]),
    lineFilter: new Set(["本线", "跨线"]),
    start: "00:00",
    end: "23:59",
    sortOrder: "asc",
    trainPrefix: DEFAULT_PREFIX,
    trainNumber: "",
    trainDraft: "",
    selected: null
  };

  const $ = (id) => document.getElementById(id);
  const toMin = (t) => {
    if (!t) return null;
    const parts = String(t).split(":");
    if (parts.length !== 2) return null;
    return Number(parts[0]) * 60 + Number(parts[1]);
  };
  const dayMin = (t, day) => {
    const m = toMin(t);
    return m === null ? null : m + (Number(day) || 0) * 1440;
  };
  const fmtTime = (t, day) => {
    if (!t) return "—";
    return day ? `${t}<span class="daymark">+${day}</span>` : t;
  };
  const formatEmu = (emu) => {
    if (!emu || emu === "UNKNOWN") return "UNKNOWN";
    const parts = String(emu).split("&").filter(Boolean);
    if (!parts.length) return "UNKNOWN";
    const parsed = parts.map((p) => p.match(/^(.+)-([0-9]+)$/));
    if (parsed.every(Boolean) && parsed.every((p) => p[1] === parsed[0][1])) {
      return `${parsed[0][1]}-${parsed.map((p) => p[2]).join("&")}`;
    }
    return parts.join("&");
  };
  const EMU_URL = (DATA.meta && DATA.meta.emuUrl) || "";
  let emuLastUpdated = (DATA.meta && DATA.meta.emuBuiltAt) || "";
  let emuLoading = false;
  const EMU_COMPLETE = (DATA.meta && DATA.meta.emuComplete) !== false;

  function hasEmuData() {
    return TRAINS.some((t) => (t.emuCodes || []).length > 0);
  }

  function setEmuStatus(text, error = false) {
    const el = $("emuUpdated");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("error", Boolean(error));
  }

  function updateEmuStatus() {
    if (!EMU_URL) return;
    if (!EMU_COMPLETE && !hasEmuData()) {
      setEmuStatus("车底更新中");
      return;
    }
    setEmuStatus(emuLastUpdated ? `车底更新于 ${emuTimeLabel(emuLastUpdated)}` : "车底未更新");
  }

  function emuTimeLabel(value) {
    const stamp = String(value || "").match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (stamp) return `${stamp[2]}-${stamp[3]} ${stamp[4]}:${stamp[5]}`;
    const match = String(value || "").match(/\d{2}:\d{2}/);
    return match ? match[0] : (value || "刚刚");
  }

  function updateDataStatus() {
    const el = $("dataUpdated");
    if (!el) return;
    const builtAt = (DATA.meta && DATA.meta.builtAt) || "";
    el.textContent = builtAt ? `车次更新于 ${emuTimeLabel(builtAt)}` : "";
  }

  function snapshotMap(snapshot) {
    if (!snapshot) return {};
    return snapshot.emu || snapshot.emuByCode || snapshot.trains || {};
  }

  function applyEmuSnapshot(snapshot) {
    const map = snapshotMap(snapshot);
    let changed = 0;
    TRAINS.forEach((train) => {
      const keys = [train.code, ...(train.codes || []), ...(train.aliases || [])];
      let next = null;
      for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(map, key)) {
          next = Array.isArray(map[key]) ? map[key] : [];
          break;
        }
      }
      if (next === null) return;
      const before = (train.emuCodes || []).join("&");
      const after = next.filter(Boolean).join("&");
      if (before !== after) {
        train.emuCodes = next.filter(Boolean);
        train.emu = after || "UNKNOWN";
        changed += 1;
      }
    });
    emuLastUpdated = snapshot.builtAt || snapshot.updatedAt || "";
    updateEmuStatus();
    if (changed) {
      render();
      if (state.selected) {
        const selected = TRAINS.find((t) => t.code === state.selected || (t.aliases || []).includes(state.selected));
        if (selected) $("drawerEmu").textContent = formatEmu(selected.emu);
      }
    }
    return changed;
  }

  async function refreshEmu() {
    if (!EMU_URL || emuLoading) return;
    const now = Date.now();
    emuLoading = true;
    setEmuStatus("车底更新中");
    try {
      const sep = EMU_URL.includes("?") ? "&" : "?";
      const response = await fetch(`${EMU_URL}${sep}v=${now}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const snapshot = await response.json();
      const changed = applyEmuSnapshot(snapshot);
      const label = emuTimeLabel(emuLastUpdated);
      if (!EMU_COMPLETE && !hasEmuData()) {
        setEmuStatus("车底更新中");
      } else {
        setEmuStatus(`车底更新于 ${label}`);
      }
    } catch (error) {
      setEmuStatus(location.protocol === "file:" ? "本地文件模式：车底需 HTTP 访问" : "车底快照暂不可用", true);
    } finally {
      emuLoading = false;
    }
  }

  function initEmuRefresh() {
    if (!EMU_URL) return;
    const wrap = $("emuRefreshWrap");
    if (wrap) wrap.hidden = false;
    updateEmuStatus();
    updateDataStatus();
    return refreshEmu();
  }
  const allCodes = (train) => [...new Set(
    [train.code, ...(train.codes || []), ...(train.aliases || [])].filter(Boolean)
  )];
  const displayCode = (train) => {
    return allCodes(train).join("/");
  };
  const trainNoParts = (code) => {
    const match = String(code || "").toUpperCase().match(/^([A-Z]+)([0-9]+)$/);
    return match ? { prefix: match[1], number: match[2] } : null;
  };
  function matchesTrainNo(train) {
    const raw = state.trainNumber.trim().replace(/[^0-9]/g, "");
    if (!raw) return true;
    const query = raw.replace(/^0+/, "") || "0";
    const codes = allCodes(train);
    return codes.some((code) => {
      const parts = trainNoParts(code);
      if (!parts || parts.prefix !== state.trainPrefix) return false;
      return (parts.number.replace(/^0+/, "") || "0") === query;
    });
  }

  function exactTrainByQuery() {
    const number = state.trainNumber.trim().replace(/[^0-9]/g, "").replace(/^0+/, "");
    if (!number) return null;
    return TRAINS.find((train) => {
      const codes = allCodes(train);
      return codes.some((code) => {
        const parts = trainNoParts(code);
        return parts && parts.prefix === state.trainPrefix && parts.number.replace(/^0+/, "") === number;
      });
    }) || null;
  }
  let timeTarget = "start";
  let timeHour = 0;
  let timeMinute = 0;
  let timeRenderTimer = null;
  let dateYear = Number(state.date.slice(0, 4));
  let dateMonth = Number(state.date.slice(5, 7));
  let dateDay = Number(state.date.slice(8, 10));

  const pad2 = (n) => String(n).padStart(2, "0");

  function syncTimeLabels() {
    $("timeStartLabel").textContent = state.start;
    $("timeEndLabel").textContent = state.end;
  }

  function syncDateLabels() {
    $("dateLabel").textContent = shortDate(state.date);
    const index = DATA_DATES.indexOf(state.date);
    const prevBtn = $("datePrevBtn");
    const nextBtn = $("dateNextBtn");
    if (prevBtn) prevBtn.disabled = index <= 0;
    if (nextBtn) nextBtn.disabled = index < 0 || index >= DATA_DATES.length - 1;
  }

  function stepDate(delta) {
    const index = DATA_DATES.indexOf(state.date);
    const target = DATA_DATES[index + delta];
    if (!target) return;
    const query = state.station ? "?station=" + encodeURIComponent(state.station) : "";
    location.href = dateHref(target) + query;
  }

  function dateHref(key) {
    return "./jinghu_" + key.replace(/-/g, "") + ".html";
  }

  function latestDateHTML() {
    const latest = latestDate();
    if (latest === DATA_DATE) return `<strong>${shortDate(latest)}</strong>`;
    return `<a href="${dateHref(latest)}">${shortDate(latest)}</a>`;
  }

  function updateDataNotice() {
    const notice = $("dataNotice");
    if (!notice) return;
    const today = todayKey();
    const latest = latestDate();
    if (DATA_DATE === today) {
      notice.hidden = true;
      notice.textContent = "";
      return;
    }
    const current = `<strong>${shortDate(DATA_DATE)}</strong>`;
    const latestLink = latestDateHTML();
    const viewing = `当前查看日期为${current}，最新可用日期为${latestLink}。`;
    if (DATA_DATES.includes(today)) {
      notice.innerHTML = viewing;
    } else {
      notice.innerHTML = `今日数据未生成（${today}）。${viewing}`;
    }
    notice.hidden = false;
  }

  let renderFrame = 0;
  function scheduleRender() {
    if (renderFrame) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      render();
    });
  }

  function scheduleTimeRender() {
    clearTimeout(timeRenderTimer);
    timeRenderTimer = setTimeout(() => render(), 80);
  }

  function buildTimeLists() {
    const hours = Array.from({ length: 24 }, (_, i) =>
      `<button type="button" class="time-option" role="option" data-value="${i}">${pad2(i)}</button>`
    ).join("");
    const minutes = Array.from({ length: 60 }, (_, i) =>
      `<button type="button" class="time-option" role="option" data-value="${i}">${pad2(i)}</button>`
    ).join("");
    $("hourList").innerHTML = hours;
    $("minuteList").innerHTML = minutes;
    $("hourList").querySelectorAll(".time-option").forEach((button) => {
      button.addEventListener("click", () => {
        selectTimePart("hour", Number(button.dataset.value));
        scrollSelectedTime();
      });
    });
    $("minuteList").querySelectorAll(".time-option").forEach((button) => {
      button.addEventListener("click", () => {
        selectTimePart("minute", Number(button.dataset.value));
        scrollSelectedTime();
      });
    });
    bindTimeWheel($("hourList"));
    bindTimeWheel($("minuteList"));
    document.querySelectorAll(".time-scroll").forEach(bindTimeScrollbar);
    window.addEventListener("resize", updateTimeScrollbars);
  }

  function markTimeOptions() {
    [$("hourList"), $("minuteList")].forEach((list) => {
      list.querySelectorAll(".time-option").forEach((button) => {
        const selected = Number(button.dataset.value) ===
          (list.id === "hourList" ? timeHour : timeMinute);
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-selected", String(selected));
      });
    });
  }

  function scrollSelectedTime() {
    [$("hourList"), $("minuteList")].forEach((list) => {
      const value = list.id === "hourList" ? timeHour : timeMinute;
      const row = list.querySelector(`.time-option[data-value="${value}"]`);
      if (!row) return;
      const top = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
      list.scrollTop = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, Math.round(top)));
      list.scrollTop = Math.round(list.scrollTop);
    });
  }

  function layoutTimeMenu() {
    const start = $("timeStartBtn");
    const end = $("timeEndBtn");
    const menu = $("timeMenu");
    if (!start || !end || !menu) return;
    const range = start.closest(".time-range");
    if (!range) return;
    const rr = range.getBoundingClientRect();
    const sr = start.getBoundingClientRect();
    const er = end.getBoundingClientRect();
    const px = (v) => `${Math.round(v * 1000) / 1000}px`;
    menu.style.left = px(sr.left - rr.left);
    menu.style.right = "auto";
    menu.style.width = px(er.right - sr.left);
  }

  function openTimePicker(kind) {
    const menu = $("timeMenu");
    if (!menu.hidden && timeTarget === kind) {
      closeTimePicker();
      return;
    }
    closeStationMenus();
    closeDateMenu();
    closeTrainPrefixMenu();
    timeTarget = kind;
    const [h, m] = state[kind].split(":").map(Number);
    timeHour = h;
    timeMinute = m;
    $("timeMenuTitle").textContent = kind === "start" ? "开始时间" : "结束时间";
    $("timeStartBtn").classList.toggle("active", kind === "start");
    $("timeEndBtn").classList.toggle("active", kind === "end");
    $("timeStartBtn").setAttribute("aria-expanded", String(kind === "start"));
    $("timeEndBtn").setAttribute("aria-expanded", String(kind === "end"));
    layoutTimeMenu();
    menu.hidden = false;
    markTimeOptions();
    setTimeout(async () => {
      scrollSelectedTime();
      updateTimeScrollbars();
    }, 0);
  }

  function closeTimePicker() {
    const menu = $("timeMenu");
    if (!menu) return;
    menu.hidden = true;
    $("timeStartBtn").classList.remove("active");
    $("timeEndBtn").classList.remove("active");
    $("timeStartBtn").setAttribute("aria-expanded", "false");
    $("timeEndBtn").setAttribute("aria-expanded", "false");
  }

  function selectTimePart(part, value) {
    if (part === "hour") {
      timeHour = Math.max(0, Math.min(23, value));
    } else {
      timeMinute = Math.max(0, Math.min(59, value));
    }
    state[timeTarget] = `${pad2(timeHour)}:${pad2(timeMinute)}`;
    syncTimeLabels();
    markTimeOptions();
    scheduleTimeRender();
  }

  function stepTime(part, delta) {
    const current = part === "hour" ? timeHour : timeMinute;
    const next = part === "hour"
      ? Math.max(0, Math.min(23, current + delta))
      : Math.max(0, Math.min(59, current + delta));
    if (next === current) return;
    selectTimePart(part, next);
    scrollSelectedTime();
  }

  function updateTimeScrollbars() {
    document.querySelectorAll(".time-scroll").forEach((scrollbar) => {
      const list = $(scrollbar.dataset.scroll);
      const thumb = scrollbar.querySelector(".time-scroll-thumb");
      if (!list || !thumb) return;
      const track = scrollbar.clientHeight;
      if (!track) return;
      const thumbHeight = Math.max(28, Math.min(track, track * list.clientHeight / list.scrollHeight));
      const maxThumb = track - thumbHeight;
      const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
      thumb.style.height = `${thumbHeight}px`;
      thumb.style.top = `${maxScroll > 0 ? list.scrollTop / maxScroll * maxThumb : 0}px`;
    });
  }

  function bindTimeScrollbar(scrollbar) {
    const list = $(scrollbar.dataset.scroll);
    const thumb = scrollbar.querySelector(".time-scroll-thumb");
    if (!list || !thumb) return;
    let dragging = false;
    let startY = 0;
    let startScroll = 0;
    let maxScroll = 0;

    thumb.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      startY = event.clientY;
      startScroll = list.scrollTop;
      maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
      thumb.classList.add("dragging");
      thumb.setPointerCapture(event.pointerId);
    });

    thumb.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      const track = scrollbar.clientHeight;
      const maxThumb = Math.max(1, track - thumb.offsetHeight);
      const next = startScroll + (event.clientY - startY) / maxThumb * maxScroll;
      list.scrollTop = Math.round(Math.max(0, Math.min(maxScroll, next)));
    });

    const endDrag = (event) => {
      if (!dragging) return;
      dragging = false;
      list.scrollTop = Math.round(list.scrollTop);
      thumb.classList.remove("dragging");
      if (thumb.hasPointerCapture(event.pointerId)) thumb.releasePointerCapture(event.pointerId);
    };
    thumb.addEventListener("pointerup", endDrag);
    thumb.addEventListener("pointercancel", endDrag);

    scrollbar.addEventListener("pointerdown", (event) => {
      if (event.target === thumb) return;
      const rect = scrollbar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      const maxScrollNow = Math.max(0, list.scrollHeight - list.clientHeight);
      list.scrollTop = Math.round(Math.max(0, ratio * maxScrollNow - list.clientHeight / 2));
    });

    list.addEventListener("scroll", updateTimeScrollbars, { passive: true });
  }

  function bindTimeWheel(list) {
    const part = list.id === "hourList" ? "hour" : "minute";
    let accumulated = 0;
    list.addEventListener("wheel", (event) => {
      if (!event.deltaY) return;
      event.preventDefault();
      event.stopPropagation();
      accumulated += event.deltaY;
      if (Math.abs(accumulated) < 25) return;
      const direction = accumulated > 0 ? 1 : -1;
      accumulated = 0;
      const rowHeight = list.querySelector(".time-option")?.offsetHeight || 30;
      const step = part === "minute" ? 3 : 1;
      const maxTop = list.scrollHeight - list.clientHeight;
      list.scrollTop = Math.round(Math.max(0, Math.min(maxTop, list.scrollTop + direction * rowHeight * step)));
    }, { passive: false });
    list.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      stepTime(part, event.key === "ArrowDown" ? 1 : -1);
    });
  }

  function bindStationWheel(list) {
    let accumulated = 0;
    list.addEventListener("wheel", (event) => {
      if (!event.deltaY) return;
      if (list.scrollHeight <= list.clientHeight) return;
      event.preventDefault();
      accumulated += event.deltaY;
      const threshold = event.deltaMode === 1 ? 3 : event.deltaMode === 2 ? 1 : 40;
      if (Math.abs(accumulated) < threshold) return;
      const direction = accumulated > 0 ? 1 : -1;
      accumulated = 0;
      const rowHeight = list.querySelector(".station-option")?.offsetHeight || 30;
      const maxTop = list.scrollHeight - list.clientHeight;
      list.scrollTop = Math.max(0, Math.min(maxTop, list.scrollTop + direction * rowHeight * 3));
    }, { passive: false });
  }

  function daysInMonth(month) {
    return new Date(dateYear, month, 0).getDate();
  }

  function availableDays(year, month) {
    return DATA_DATES
      .filter((key) => Number(key.slice(0, 4)) === year && Number(key.slice(5, 7)) === month)
      .map((key) => Number(key.slice(8, 10)));
  }

  function nearestDay(days, target) {
    return days.reduce((best, day) => (Math.abs(day - target) < Math.abs(best - target) ? day : best), days[0]);
  }

  function yearForMonth(month) {
    const years = DATA_DATES
      .filter((key) => Number(key.slice(5, 7)) === month)
      .map((key) => Number(key.slice(0, 4)));
    if (!years.length) return dateYear;
    return years.includes(dateYear) ? dateYear : years[0];
  }

  function dateOptionHTML(value, enabled) {
    const attrs = enabled ? "" : ' disabled aria-disabled="true"';
    return `<button type="button" class="date-option" role="option" data-value="${value}"${attrs}>${pad2(value)}</button>`;
  }

  function buildMonthList() {
    const months = new Set(DATA_DATES.map((key) => Number(key.slice(5, 7))));
    $("monthList").innerHTML = Array.from({ length: 12 }, (_, i) => dateOptionHTML(i + 1, months.has(i + 1))).join("");
  }

  function buildDayList() {
    const days = new Set(availableDays(dateYear, dateMonth));
    $("dayList").innerHTML = Array.from({ length: daysInMonth(dateMonth) }, (_, i) => dateOptionHTML(i + 1, days.has(i + 1))).join("");
  }

  function bindDateWheel(list, part) {
    let accumulated = 0;
    list.addEventListener("wheel", (event) => {
      if (!event.deltaY) return;
      event.preventDefault();
      accumulated += event.deltaY;
      if (Math.abs(accumulated) < 25) return;
      const direction = accumulated > 0 ? 1 : -1;
      accumulated = 0;
      const rowHeight = list.querySelector(".date-option")?.offsetHeight || 30;
      const step = part === "month" ? 1 : 3;
      const maxTop = list.scrollHeight - list.clientHeight;
      list.scrollTop = Math.round(Math.max(0, Math.min(maxTop, list.scrollTop + direction * rowHeight * step)));
    }, { passive: false });
  }

  function buildDateLists() {
    buildMonthList();
    buildDayList();
    $("monthList").addEventListener("click", (event) => {
      const button = event.target.closest(".date-option");
      if (button) selectDatePart("month", Number(button.dataset.value));
    });
    $("dayList").addEventListener("click", (event) => {
      const button = event.target.closest(".date-option");
      if (button) selectDatePart("day", Number(button.dataset.value));
    });
    ["pointerover", "focusin"].forEach((evt) => {
      $("monthList").addEventListener(evt, (event) => {
        const button = event.target.closest(".date-option");
        if (!button || button.disabled) return;
        prefetchDateParts(dateYear, Number(button.dataset.value), dateDay);
      }, { passive: true });
      $("dayList").addEventListener(evt, (event) => {
        const button = event.target.closest(".date-option");
        if (!button || button.disabled) return;
        prefetchDateParts(dateYear, dateMonth, Number(button.dataset.value));
      }, { passive: true });
    });
    bindDateWheel($("monthList"), "month");
    bindDateWheel($("dayList"), "day");
  }

  function markDateOptions() {
    [$("monthList"), $("dayList")].forEach((list) => {
      const selected = list.id === "monthList" ? dateMonth : dateDay;
      list.querySelectorAll(".date-option").forEach((button) => {
        if (button.disabled) return;
        const isSelected = Number(button.dataset.value) === selected;
        button.classList.toggle("selected", isSelected);
        button.setAttribute("aria-selected", String(isSelected));
      });
    });
  }

  function scrollDateLists() {
    [$("monthList"), $("dayList")].forEach((list) => {
      const selected = list.id === "monthList" ? dateMonth : dateDay;
      const option = list.querySelector(`.date-option[data-value="${selected}"]`);
      if (!option) return;
      const top = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
      list.scrollTop = Math.round(Math.max(0, Math.min(list.scrollHeight - list.clientHeight, top)));
    });
    updateTimeScrollbars();
  }

  function layoutFilterMenus() {
    const dateField = $("dateField");
    const stationField = document.querySelector(".station-field");
    const dateMenu = $("dateMenu");
    const stationMenu = $("stationMenu");
    if (!dateField || !stationField || !dateMenu || !stationMenu) return;
    const minWidth = 206;
    const d = dateField.getBoundingClientRect();
    const s = stationField.getBoundingClientRect();
    const visible = s.width > 0 && getComputedStyle(stationField).display !== "none";
    const px = (v) => `${Math.round(v * 1000) / 1000}px`;
    const combined = visible ? s.right - d.left : 0;
    const eachWideEnough = visible && d.width >= minWidth && s.width >= minWidth;
    const sharedWidth = visible
      ? (eachWideEnough ? (d.width + s.width) / 2 : combined)
      : Math.max(d.width || 0, minWidth);
    // 两个下拉框共用同一宽度与左边界；保留小数像素，避免 Math.round 造成来回切换时约 0.5px 偏移。
    dateMenu.style.left = "0px";
    dateMenu.style.right = "auto";
    dateMenu.style.width = px(sharedWidth);
    if (!visible) return;
    const picker = stationField.querySelector(".station-picker");
    if (!picker) return;
    const p = picker.getBoundingClientRect();
    stationMenu.style.left = px(d.left - p.left);
    stationMenu.style.right = "auto";
    stationMenu.style.width = px(sharedWidth);
  }

  function openDateMenu() {
    layoutFilterMenus();
    const parts = state.date.split("-").map(Number);
    dateYear = parts[0];
    dateMonth = parts[1];
    dateDay = parts[2];
    buildDayList();
    markDateOptions();
    closeStationMenus();
    closeTrainPrefixMenu();
    closeTimePicker();
    $("dateMenu").hidden = false;
    $("dateBtn").setAttribute("aria-expanded", "true");
    setTimeout(() => {
      scrollDateLists();
      updateTimeScrollbars();
    }, 0);
  }

  function closeDateMenu() {
    $("dateMenu").hidden = true;
    $("dateBtn").setAttribute("aria-expanded", "false");
  }

  function selectDatePart(part, value) {
    if (part === "month") {
      const year = yearForMonth(value);
      const days = availableDays(year, value);
      if (!days.length) return;
      dateMonth = value;
      dateYear = year;
      dateDay = days.includes(dateDay) ? dateDay : nearestDay(days, dateDay);
      buildDayList();
      markDateOptions();
      scrollDateLists();
      prefetchDateParts(dateYear, dateMonth, dateDay, true);
      return;
    }
    if (!availableDays(dateYear, dateMonth).includes(value)) return;
    dateDay = value;
    markDateOptions();
    scrollDateLists();
    prefetchDateParts(dateYear, dateMonth, dateDay, true);
  }

  function passMinutes(at) {
    const sec = Number(at && at.refSec);
    if (Number.isFinite(sec)) return sec / 60;
    return dayMin(at.ref, at.refDay);
  }

  function atFor(train, stationName) {
    const node = train.timeline.find((n) => n.station === stationName);
    if (!node) return null;
    if (node.status === "pass") {
      return {
        station: stationName,
        status: "pass",
        ref: node.ref || null,
        refDay: node.refDay || 0,
        refSec: Number.isFinite(Number(node.refSec)) ? Number(node.refSec) : null,
        prev: node.prev || "",
        next: node.next || "",
        note: node.note || ""
      };
    }
    if (node.status === "origin") {
      return {
        station: stationName,
        status: "stop",
        arr: node.dep,
        dep: node.dep,
        arrDay: node.depDay || 0,
        depDay: node.depDay || 0,
        kind: "origin"
      };
    }
    if (node.status === "dest") {
      return {
        station: stationName,
        status: "stop",
        arr: node.arr,
        dep: node.arr,
        arrDay: node.arrDay || 0,
        depDay: node.arrDay || 0,
        kind: "dest"
      };
    }
    return {
      station: stationName,
      status: "stop",
      arr: node.arr,
      dep: node.dep,
      arrDay: node.arrDay || 0,
      depDay: node.depDay || 0,
      kind: "stop"
    };
  }

  let runInfoCacheKey = "";
  let runInfoCache = new Map();

  function corridorRun(train) {
    return Array.isArray(train.routeSegments) && train.routeSegments.length > 0;
  }

  function stationRunInfo(train, stationName) {
    const cacheKey = `${state.date}|${stationName}`;
    if (runInfoCacheKey !== cacheKey) {
      runInfoCacheKey = cacheKey;
      runInfoCache = new Map();
    }
    if (runInfoCache.has(train.code)) return runInfoCache.get(train.code);
    const at = atFor(train, stationName);
    let result = null;
    if (at && at.status === "stop") {
      result = {
        kind: "stop",
        start: dayMin(at.arr, at.arrDay),
        end: dayMin(at.dep, at.depDay),
        at
      };
    } else if (at && at.status === "pass" && at.ref) {
      result = { kind: "pass", time: passMinutes(at), at };
    }
    runInfoCache.set(train.code, result);
    return result;
  }

  function onJinghuAt(train, stationName) {
    if (Array.isArray(train.routeStations) && train.routeStations.length) {
      return train.routeStations.includes(stationName);
    }
    const jhNodes = (train.timeline || []).filter((node) => STATIONS.includes(node.station));
    if (jhNodes.length <= 1) return jhNodes.some((node) => node.station === stationName);
    const idx = STATIONS.indexOf(stationName);
    if (idx < 0) return false;
    return Boolean(corridorGrid(train)[idx]);
  }

  function stationSegmentKey(train, stationName) {
    const node = (train.timeline || []).find((item) => item.station === stationName);
    return node && node.prev && node.next ? `${node.prev}|${node.next}` : "";
  }

  function sameLineAt(a, b, stationName) {
    const ka = stationSegmentKey(a, stationName);
    const kb = stationSegmentKey(b, stationName);
    return !ka || !kb || ka === kb;
  }

  function nextTimelineNode(train, stationName) {
    const nodes = train.timeline || [];
    const index = nodes.findIndex((node) => node.station === stationName);
    return index >= 0 ? nodes[index + 1] || null : null;
  }

  function runDeparture(info) {
    if (!info) return null;
    if (info.kind === "pass") return info.time;
    return info.end !== null && info.end !== undefined ? info.end : info.start;
  }

  function runArrival(info) {
    if (!info) return null;
    if (info.kind === "pass") return info.time;
    return info.start !== null && info.start !== undefined ? info.start : info.end;
  }

  function overtakeRelation(train) {
    if (!corridorRun(train)) return null;
    if (!onJinghuAt(train, state.station)) return null;
    const self = stationRunInfo(train, state.station);
    if (!self) return null;
    const waitPeers = [];
    const passPeers = [];
    (STATION_TRAINS.get(state.station) || []).forEach((other) => {
      if (other === train) return;
      if (!corridorRun(other)) return;
      if (other.dir !== train.dir) return;
      if (!sameLineAt(train, other, state.station)) return;
      if (!TRAIN_TYPE_SET.has(other.type)) return;
      if (!onJinghuAt(other, state.station)) return;
      const otherInfo = stationRunInfo(other, state.station);
      if (!otherInfo) return;
      if (self.kind === "stop") {
        if (self.start !== null && self.end !== null && self.end > self.start) {
          if (otherInfo.kind === "pass" && otherInfo.time >= self.start && otherInfo.time <= self.end) {
            waitPeers.push({ train: other, kind: otherInfo.kind, time: otherInfo.time, start: otherInfo.start, end: otherInfo.end });
          } else if (otherInfo.kind === "stop" &&
            otherInfo.start !== null && otherInfo.end !== null) {
            if (otherInfo.start > self.start && otherInfo.end < self.end) {
              waitPeers.push({ train: other, kind: otherInfo.kind, time: otherInfo.start, start: otherInfo.start, end: otherInfo.end });
            } else if (self.start > otherInfo.start && self.end < otherInfo.end) {
              passPeers.push({ train: other, kind: otherInfo.kind, time: self.start, start: otherInfo.start, end: otherInfo.end });
            }
          }
        }
      } else if (self.kind === "pass" && self.time !== null &&
        otherInfo.kind === "stop" &&
        otherInfo.start !== null && otherInfo.end !== null &&
        otherInfo.start <= self.time && self.time <= otherInfo.end) {
        passPeers.push({ train: other, kind: otherInfo.kind, time: self.time, start: otherInfo.start, end: otherInfo.end });
      }
    });
    const nextNode = nextTimelineNode(train, state.station);
    if (nextNode) {
      const selfNext = stationRunInfo(train, nextNode.station);
      if (selfNext) {
        const selfCur = runDeparture(self);
        const selfNextTime = runArrival(selfNext);
        if (selfCur !== null && selfNextTime !== null) {
          (STATION_TRAINS.get(state.station) || []).forEach((other) => {
            if (other === train) return;
            if (!corridorRun(other)) return;
            if (other.dir !== train.dir) return;
            if (!sameLineAt(train, other, state.station)) return;
            if (!TRAIN_TYPE_SET.has(other.type)) return;
            if (!onJinghuAt(other, state.station)) return;
            const otherInfo = stationRunInfo(other, state.station);
            const otherNextNode = nextTimelineNode(other, state.station);
            if (!otherInfo || !otherNextNode || otherNextNode.station !== nextNode.station) return;
            const otherNext = stationRunInfo(other, otherNextNode.station);
            if (!otherNext) return;
            const otherCur = runDeparture(otherInfo);
            const otherNextTime = runArrival(otherNext);
            if (otherCur === null || otherNextTime === null) return;
            if (selfCur < otherCur && selfNextTime > otherNextTime) {
              if (!waitPeers.some((peer) => peer.train.code === other.code)) {
                waitPeers.push({ train: other, kind: otherInfo.kind, time: selfCur, start: otherInfo.start, end: otherInfo.end, segment: true });
              }
            } else if (selfCur > otherCur && selfNextTime < otherNextTime) {
              if (!passPeers.some((peer) => peer.train.code === other.code)) {
                passPeers.push({ train: other, kind: otherInfo.kind, time: selfCur, start: otherInfo.start, end: otherInfo.end, segment: true });
              }
            }
          });
        }
      }
    }
    [waitPeers, passPeers].forEach((peers) =>
      peers.sort((a, b) => a.time - b.time || a.train.code.localeCompare(b.train.code))
    );
    return { selfKind: self.kind, waitPeers, passPeers };
  }

  function reverseRelation(train) {
    if (!corridorRun(train)) return null;
    if (!onJinghuAt(train, state.station)) return null;
    const self = stationRunInfo(train, state.station);
    if (!self) return null;
    const peers = [];
    (STATION_TRAINS.get(state.station) || []).forEach((other) => {
      if (other === train) return;
      if (!corridorRun(other)) return;
      if (other.dir === train.dir) return;
      if (!sameLineAt(train, other, state.station)) return;
      if (!TRAIN_TYPE_SET.has(other.type)) return;
      if (!onJinghuAt(other, state.station)) return;
      const otherInfo = stationRunInfo(other, state.station);
      if (!otherInfo) return;
      let time = null;
      if (self.kind === "pass" && self.time !== null &&
        otherInfo.kind === "stop" &&
        otherInfo.start !== null && otherInfo.end !== null &&
        otherInfo.start <= self.time && self.time <= otherInfo.end) {
        time = otherInfo.start;
      } else if (self.kind === "stop" && self.start !== null && self.end !== null && self.end > self.start &&
        otherInfo.kind === "pass" && otherInfo.time !== null &&
        otherInfo.time >= self.start && otherInfo.time <= self.end) {
        time = otherInfo.time;
      }
      if (time !== null) peers.push({ train: other, kind: otherInfo.kind, time, start: otherInfo.start, end: otherInfo.end });
    });
    peers.sort((a, b) => a.time - b.time || a.train.code.localeCompare(b.train.code));
    return { kind: self.kind, peers };
  }

  function stationTimeMinute(train) {
    const info = stationRunInfo(train, state.station);
    if (!info) return null;
    return info.kind === "pass" ? info.time : info.start;
  }

  function clockFromMinute(minute) {
    if (minute === null) return null;
    const day = Math.floor(minute / 1440);
    const rest = ((minute % 1440) + 1440) % 1440;
    const shown = Math.floor(rest);
    return { time: `${pad2(Math.floor(shown / 60))}:${pad2(shown % 60)}`, day };
  }

  function clockText(minute) {
    const clock = clockFromMinute(minute);
    if (!clock) return "—";
    return (clock.day ? `+${clock.day} ` : "") + clock.time;
  }

  function neighborRouteIndex(train, stationName) {
    if (!Array.isArray(train.routeStations)) return -1;
    return train.routeStations.indexOf(stationName);
  }

  function neighborSideStation(train, stationName, side) {
    const index = neighborRouteIndex(train, stationName);
    if (index < 0) return null;
    const step = train.dir === "up" ? -1 : 1;
    const target = side === "pre" ? index - step : index + step;
    if (target < 0 || target >= train.routeStations.length) return null;
    return train.routeStations[target];
  }

  function neighborHasSide(train, stationName, side) {
    return Boolean(neighborSideStation(train, stationName, side));
  }

  function neighborEventAt(train, stationName, phase) {
    const at = atFor(train, stationName);
    if (!at) return null;
    if (at.status === "pass") {
      const time = passMinutes(at);
      return time === null ? null : { time, kind: "pass" };
    }
    const time = phase === "pre"
      ? dayMin(at.arr, at.arrDay)
      : dayMin(at.dep, at.depDay);
    return time === null ? null : { time, kind: "stop" };
  }

  function neighborCommonSide(a, b, stationName, side) {
    if (a.dir !== b.dir) return null;
    const ia = neighborRouteIndex(a, stationName);
    const ib = neighborRouteIndex(b, stationName);
    if (ia < 0 || ib < 0) return null;
    const step = a.dir === "up" ? -1 : 1;
    const delta = side === "pre" ? -step : step;
    const phase = side === "pre" ? "post" : "pre";
    const limit = side === "pre"
      ? Math.min(step > 0 ? ia : a.routeStations.length - 1 - ia, step > 0 ? ib : b.routeStations.length - 1 - ib)
      : Math.min(step > 0 ? a.routeStations.length - 1 - ia : ia, step > 0 ? b.routeStations.length - 1 - ib : ib);
    for (let k = 1; k <= limit; k += 1) {
      const sa = a.routeStations[ia + delta * k];
      const sb = b.routeStations[ib + delta * k];
      if (!sa || sa !== sb) continue;
      const ea = neighborEventAt(a, sa, phase);
      const eb = neighborEventAt(b, sb, phase);
      if (ea && eb && ea.time !== eb.time) return ea.time - eb.time;
    }
    return null;
  }

  function neighborTieOrder(a, b, stationName, phase) {
    const bothPass = a.kind === "pass" && b.kind === "pass";
    if (bothPass) {
      const nextSide = neighborCommonSide(a.train, b.train, stationName, "post");
      if (nextSide !== null) return nextSide;
      const prevSide = neighborCommonSide(a.train, b.train, stationName, "pre");
      if (prevSide !== null) return prevSide;
      return 0;
    }
    const primary = neighborCommonSide(a.train, b.train, stationName, phase);
    if (primary !== null) return primary;
    const fallback = neighborCommonSide(a.train, b.train, stationName, phase === "pre" ? "post" : "pre");
    return fallback !== null ? fallback : 0;
  }

  function neighborBoardAt(stationName, phase, side, dir) {
    const board = [];
    (STATION_TRAINS.get(stationName) || []).forEach((other) => {
      if (other.dir !== dir) return;
      if (!TRAIN_TYPE_SET.has(other.type)) return;
      if (!onJinghuAt(other, stationName)) return;
      if (!neighborHasSide(other, stationName, side)) return;
      const event = neighborEventAt(other, stationName, phase);
      if (!event) return;
      board.push({ train: other, time: event.time, kind: event.kind });
    });
    board.sort((a, b) => {
      const dt = a.time - b.time;
      if (dt) return dt;
      if (a.kind !== b.kind) {
        return phase === "pre"
          ? (a.kind === "stop" ? -1 : 1)
          : (a.kind === "pass" ? -1 : 1);
      }
      const tie = neighborTieOrder(a, b, stationName, phase);
      return tie || a.train.code.localeCompare(b.train.code);
    });
    return board;
  }

  function neighborAt(board, train, direction) {
    const index = board.findIndex((item) => item.train.code === train.code);
    if (index < 0) return null;
    if (direction === "front") return index > 0 ? board[index - 1] : null;
    return index + 1 < board.length ? board[index + 1] : null;
  }

  function sameDirectionNeighbors(train) {
    if (!onJinghuAt(train, state.station)) return null;
    const result = {
      front: { before: null, after: null },
      rear: { before: null, after: null }
    };
    if (neighborHasSide(train, state.station, "pre")) {
      const beforeBoard = neighborBoardAt(state.station, "pre", "pre", train.dir);
      result.front.before = neighborAt(beforeBoard, train, "front");
      if (atFor(train, state.station)?.status === "pass") {
        result.rear.before = neighborAt(beforeBoard, train, "rear");
      } else {
        const previousStation = neighborSideStation(train, state.station, "pre");
        if (previousStation) {
          const previousAfterBoard = neighborBoardAt(previousStation, "post", "post", train.dir);
          result.rear.before = neighborAt(previousAfterBoard, train, "rear");
        }
      }
    }
    if (neighborHasSide(train, state.station, "post")) {
      const afterBoard = neighborBoardAt(state.station, "post", "post", train.dir);
      result.front.after = neighborAt(afterBoard, train, "front");
      result.rear.after = neighborAt(afterBoard, train, "rear");
    }
    return result;
  }

  function peerCodeHTML(peer) {
    if (!peer) return '<span class="ops-empty">无</span>';
    return `<button type="button" class="ops-code" data-code="${peer.train.code}">${displayCode(peer.train)}</button>`;
  }

  function peerChainHTML(before, after) {
    if (!before && !after) return '<span class="ops-empty">无</span>';
    if (before && after && before.train.code === after.train.code) return peerCodeHTML(before);
    return `${peerCodeHTML(before)}<span class="peer-arrow">→</span>${peerCodeHTML(after)}`;
  }

  function drawerPeersHTML(train) {
    const neighbors = sameDirectionNeighbors(train);
    const front = neighbors ? neighbors.front : { before: null, after: null };
    const rear = neighbors ? neighbors.rear : { before: null, after: null };
    return `<div class="drawer-peer-block">
      <span class="drawer-peer-title">同向邻车：</span>
      <div class="drawer-peer-rows">
        <div class="drawer-peer-row"><span class="drawer-peer-key">前：</span><span class="drawer-peer-chain">${peerChainHTML(front.before, front.after)}</span></div>
        <div class="drawer-peer-row"><span class="drawer-peer-key">后：</span><span class="drawer-peer-chain">${peerChainHTML(rear.before, rear.after)}</span></div>
      </div>
    </div>`;
  }

  function peerTimeHTML(peer) {
    if (peer.kind === "stop" && peer.start !== null && peer.start !== undefined &&
      peer.end !== null && peer.end !== undefined && peer.end > peer.start) {
      const start = clockFromMinute(peer.start);
      const end = clockFromMinute(peer.end);
      if (start && end) {
        return `<span class="peer-time">${fmtTime(start.time, start.day)}-${fmtTime(end.time, end.day)}</span>`;
      }
    }
    if (peer.time !== null && peer.time !== undefined) {
      const clock = clockFromMinute(peer.time);
      if (clock) return `<span class="peer-time">${fmtTime(clock.time, clock.day)}</span>`;
    }
    return "";
  }

  function opsPeersHTML(peers, showTime = false) {
    return peers.length
      ? peers.map((peer, index) =>
        `${index ? '<span class="ops-sep">、</span>' : ""}<button type="button" class="ops-code" data-code="${peer.train.code}">${displayCode(peer.train)}</button>${showTime ? peerTimeHTML(peer) : ""}`
      ).join("")
      : '<span class="ops-empty">无</span>';
  }

  function drawerOpsHTML(train) {
    const relation = overtakeRelation(train);
    let rows = "";
    if (relation) {
      const groups = [];
      if (relation.waitPeers.length) groups.push({ label: "同向待避", peers: relation.waitPeers });
      if (relation.passPeers.length) groups.push({ label: "同向踩车", peers: relation.passPeers });
      if (!groups.length) {
        groups.push({
          label: relation.selfKind === "stop" ? "同向待避" : "同向踩车",
          peers: []
        });
      }
      groups.forEach((group) => {
        rows += `<div class="drawer-ops-row"><span class="drawer-ops-label">${group.label}：</span><span class="drawer-ops-list">${opsPeersHTML(group.peers, group.label === "同向踩车")}</span></div>`;
      });
    }
    const reverse = reverseRelation(train);
    if (reverse) {
      const label = reverse.kind === "pass" ? "对向停站" : "对向通过";
      rows += `<div class="drawer-ops-row"><span class="drawer-ops-label">${label}：</span><span class="drawer-ops-list">${opsPeersHTML(reverse.peers, true)}</span></div>`;
    }
    rows += drawerPeersHTML(train);
    return `<div class="drawer-ops-main">${rows}</div><span class="drawer-ops-station">${state.station}</span>`;
  }

  const MEET_GRID = new WeakMap();

  function corridorGrid(train) {
    if (MEET_GRID.has(train)) return MEET_GRID.get(train);
    const n = STATIONS.length;
    const grid = new Array(n).fill(null);
    const jh = [];
    const posByName = new Map();
    train.timeline.forEach((at, pos) => {
      const idx = STATIONS.indexOf(at.station);
      if (idx < 0) return;
      const arr = at.arr ? dayMin(at.arr, at.arrDay) : null;
      const dep = at.dep ? dayMin(at.dep, at.depDay) : null;
      const ref = at.ref ? passMinutes(at) : null;
      const enter = dep !== null ? dep : (ref !== null ? ref : arr);
      const exit = arr !== null ? arr : (ref !== null ? ref : dep);
      if (enter === null || exit === null) return;
      grid[idx] = { enter, exit };
      jh.push({ idx, pos });
      if (!posByName.has(at.station)) posByName.set(at.station, pos);
    });
    const segments = [];
    if (Array.isArray(train.routeSegments)) {
      train.routeSegments.forEach((seg) => {
        if (!seg || !seg.a || !seg.b) return;
        const aPos = posByName.get(seg.a);
        const bPos = posByName.get(seg.b);
        if (aPos === undefined || bPos === undefined || aPos === bPos) return;
        const aIdx = STATIONS.indexOf(seg.a);
        const bIdx = STATIONS.indexOf(seg.b);
        if (aIdx < 0 || bIdx < 0) return;
        segments.push({ a: { idx: aIdx, pos: aPos }, b: { idx: bIdx, pos: bPos } });
      });
    } else {
      let gaps = 0;
      for (let k = 1; k < jh.length; k += 1) {
        const a = jh[k - 1];
        const b = jh[k];
        let separated = false;
        for (let p = a.pos + 1; p < b.pos; p += 1) {
          if (STATIONS.indexOf(train.timeline[p].station) < 0) {
            separated = true;
            break;
          }
        }
        if (separated) gaps += 1;
        else segments.push({ a, b });
      }
      if (segments.length === 1 && gaps > 0) segments.length = 0;
      if (segments.length === 1 && jh.length === 2) {
        const a = jh[0];
        const b = jh[1];
        const prev = train.timeline[a.pos - 1];
        const next = train.timeline[b.pos + 1];
        const pair = new Set([STATIONS[a.idx], STATIONS[b.idx]]);
        const connector = pair.has("上海虹桥") && pair.has("昆山南");
        if (connector && ((prev && STATIONS.indexOf(prev.station) < 0)
          || (next && STATIONS.indexOf(next.station) < 0))) {
          segments.length = 0;
        }
      }
    }
    const keep = new Set();
    segments.forEach(({ a, b }) => {
      const lo = Math.min(a.idx, b.idx);
      const hi = Math.max(a.idx, b.idx);
      if (!grid[lo] || !grid[hi]) return;
      const kmL = STATION_KM[STATIONS[lo]];
      const kmR = STATION_KM[STATIONS[hi]];
      if (kmR === kmL) return;
      const down = a.idx < b.idx;
      const start = down ? grid[lo].enter : grid[hi].enter;
      const end = down ? grid[hi].exit : grid[lo].exit;
      keep.add(lo);
      keep.add(hi);
      for (let c = lo + 1; c < hi; c += 1) {
        const ratio = down
          ? (STATION_KM[STATIONS[c]] - kmL) / (kmR - kmL)
          : (kmR - STATION_KM[STATIONS[c]]) / (kmR - kmL);
        const t = start + (end - start) * ratio;
        if (!grid[c]) grid[c] = { enter: t, exit: t };
        keep.add(c);
      }
    });
    for (let i = 0; i < n; i += 1) {
      if (!keep.has(i)) grid[i] = null;
    }
    MEET_GRID.set(train, grid);
    return grid;
  }

  function meetAll(train) {
    const my = corridorGrid(train);
    const down = train.dir === "down";
    const meets = [];
    TRAINS.forEach((other) => {
      if (other === train || other.dir === train.dir) return;
      if (!TRAIN_TYPE_SET.has(other.type)) return;
      const og = corridorGrid(other);
      const odown = other.dir === "down";
      for (let c = 0; c < STATIONS.length - 1; c += 1) {
        const A0 = my[c], A1 = my[c + 1], B0 = og[c], B1 = og[c + 1];
        if (!A0 || !A1 || !B0 || !B1) continue;
        const As = down ? A0.enter : A1.enter;
        const Ae = down ? A1.exit : A0.exit;
        const Bs = odown ? B0.enter : B1.enter;
        const Be = odown ? B1.exit : B0.exit;
        if (Ae <= As || Be <= Bs) continue;
        const den = (Ae - As) + (Be - Bs);
        const t = (Be * (Ae - As) + As * (Be - Bs)) / den;
        if (t > Math.max(As, Bs) && t < Math.min(Ae, Be)) {
          meets.push({ t, c, train: other, dir: train.dir });
        }
      }
    });
    meets.sort((a, b) => a.t - b.t || a.train.code.localeCompare(b.train.code));
    return meets;
  }

  function meetRowHTML(item) {
    const clock = clockFromMinute(Math.round(item.t));
    const a = STATIONS[item.c];
    const b = STATIONS[item.c + 1];
    const interval = item.dir === "up" ? `${b}—${a}` : `${a}—${b}`;
    return `<div class="meet-row"><span class="meet-time">${fmtTime(clock.time, clock.day)}</span><span class="meet-interval">${interval}</span><button type="button" class="ops-code" data-code="${item.train.code}">${displayCode(item.train)}</button></div>`;
  }

  function renderMeetPanel(train) {
    const listEl = $("meetList");
    if (!listEl || listEl.dataset.code === train.code) return;
    const meets = meetAll(train);
    $("meetCount").textContent = meets.length ? `${meets.length} 次` : "无";
    listEl.innerHTML = meets.length
      ? meets.map(meetRowHTML).join("")
      : '<div class="meet-empty">本车次在京沪高铁无区间交会</div>';
    listEl.dataset.code = train.code;
  }

  function dwellMinutes(arr, dep, arrDay, depDay) {
    const a = dayMin(arr, arrDay);
    const d = dayMin(dep, depDay);
    if (a === null || d === null) return 0;
    return Math.max(0, d - a);
  }

  function atInterval(train) {
    const at = atFor(train, state.station);
    if (!at) return null;
    if (at.status === "stop") {
      return [dayMin(at.arr, at.arrDay), dayMin(at.dep, at.depDay)];
    }
    if (at.status === "pass" && at.ref) {
      const m = passMinutes(at);
      return [m, m];
    }
    return null;
  }

  function sortRef(train) {
    const at = atFor(train, state.station);
    if (!at) return null;
    if (at.status === "stop") return dayMin(at.arr, at.arrDay);
    if (at.status === "pass") return passMinutes(at);
    return null;
  }

  function matchesBenchmarkFilter(train) {
    if (state.benchmarkFilter.size === 3) return true;
    if (train.benchmark === "great") return state.benchmarkFilter.has("great");
    if (train.benchmark === "benchmark") return state.benchmarkFilter.has("benchmark");
    return state.benchmarkFilter.has("non");
  }

  function matchesLineFilter(train) {
    if (state.lineFilter.size === 2) return true;
    return state.lineFilter.has(train.lineScope);
  }

  function passesFilters(train) {
    if (!DATA_DATES.includes(state.date)) return false;
    const at = atFor(train, state.station);
    if (!at) return false;
    if (!onJinghuAt(train, state.station)) return false;
    if (!state.direction.has(train.dir)) return false;
    if (!state.trainTypes.has(train.type)) return false;
    if (!matchesBenchmarkFilter(train)) return false;
    if (!matchesLineFilter(train)) return false;
    if (!matchesTrainNo(train)) return false;
    if (!state.stopType.has(at.status)) return false;

    const noTimeFilter = (!state.start && !state.end) ||
      (state.start === "00:00" && state.end === "23:59");
    if (!noTimeFilter && (state.start || state.end)) {
      const interval = atInterval(train);
      if (!interval) return false;
      const start = state.start ? toMin(state.start) : 0;
      let end = state.end ? toMin(state.end) : 24 * 60;
      if (state.start && state.end && end < start) end += 24 * 60;
      if (interval[1] < start || interval[0] > end) return false;
    }
    return true;
  }

  function filteredTrains() {
    return TRAINS
      .filter(passesFilters)
      .sort((a, b) => {
        const ra = sortRef(a), rb = sortRef(b);
        if (ra === null && rb === null) return a.code.localeCompare(b.code);
        if (ra === null) return 1;
        if (rb === null) return -1;
        if (state.sortOrder === "desc") {
          return rb - ra || b.code.localeCompare(a.code);
        }
        return ra - rb || a.code.localeCompare(b.code);
      });
  }

  function currentClockMinutes() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function renderNextBoard() {
    const el = $("nextBoard");
    if (state.trainNumber.trim()) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    const isToday = state.date === todayKey();
    const customRange = !(state.start === "00:00" && state.end === "23:59");
    const reference = customRange
      ? (toMin(state.start) || 0)
      : (isToday ? currentClockMinutes() : 0);
    const rows = { stop: [], pass: [] };
    TRAINS.forEach((train) => {
      if (!DATA_DATES.includes(state.date)) return;
      if (!state.trainTypes.has(train.type)) return;
      if (!matchesBenchmarkFilter(train)) return;
      if (!matchesLineFilter(train)) return;
      if (!matchesTrainNo(train)) return;
      if (!state.direction.has(train.dir)) return;
      const at = atFor(train, state.station);
      if (!at) return;
      if (!state.stopType.has(at.status)) return;
      if (!onJinghuAt(train, state.station)) return;
      let time = null;
      if (at.status === "stop") {
        time = at.kind === "origin" ? dayMin(at.dep, at.depDay) : dayMin(at.arr, at.arrDay);
      } else if (at.status === "pass" && at.ref) {
        time = passMinutes(at);
      }
      if (time === null || time < reference) return;
      rows[at.status].push({ train, at, time });
    });
    Object.values(rows).forEach((items) => {
      items.sort((a, b) => a.time - b.time || a.train.code.localeCompare(b.train.code));
    });

    const itemHTML = (entry, status) => {
      const time = status === "stop"
        ? (entry.at.kind === "origin" ? entry.at.dep : entry.at.arr)
        : entry.at.ref;
      const day = status === "stop"
        ? (entry.at.kind === "origin" ? entry.at.depDay : entry.at.arrDay)
        : entry.at.refDay;
      const dir = entry.train.dir === "up" ? "↑上行" : "↓下行";
      return `
        <button type="button" class="next-item" data-code="${entry.train.code}">
          <span class="next-code">${displayCode(entry.train)}</span>
          <span class="next-meta"><span class="next-time">${fmtTime(time, day)}</span><span class="next-dir">${dir}</span></span>
        </button>`;
    };
    const rowHTML = (label, status, dotClass) => {
      const items = rows[status].slice(0, 6);
      return `
        <div class="next-row">
          <div class="next-row-label"><span class="next-dot ${dotClass}"></span>${label}</div>
          <div class="next-items">${items.length ? items.map((entry) => itemHTML(entry, status)).join("") : '<div class="next-empty">无</div>'}</div>
        </div>`;
    };
    const stopLabel = isToday ? "即将停靠" : "当日停靠";
    const passLabel = isToday ? "即将跨越" : "当日跨越";
    el.innerHTML = rowHTML(stopLabel, "stop", "stop") + rowHTML(passLabel, "pass", "pass");
  }

  function trainTagsHTML(train) {
    const tags = [];
    if (train.lineScope) {
      const kind = train.lineScope === "跨线" ? " cross" : " native";
      tags.push(`<span class="train-tag line${kind}">${train.lineScope}</span>`);
    }
    if (train.benchmarkLabel) {
      tags.push(`<span class="train-tag benchmark">${train.benchmarkLabel}</span>`);
    }
    return tags.length ? `<div class="train-tags">${tags.join("")}</div>` : "";
  }

  function cardHTML(train) {
    const at = atFor(train, state.station);
    if (!at) return "";
    const dotClass = at.status === "stop" ? "stop" : "pass";
    const statusText = at.status === "stop" ? "停站" : "跨站";
    let timeHTML = "";
    if (at.status === "stop") {
      if (at.kind === "origin") {
        timeHTML = fmtTime(at.dep, at.depDay);
      } else if (at.kind === "dest") {
        timeHTML = fmtTime(at.arr, at.arrDay);
      } else {
        timeHTML = `${fmtTime(at.arr, at.arrDay)}-${fmtTime(at.dep, at.depDay)}`;
      }
    } else {
      timeHTML = `<span class="est">预计跨越</span>${fmtTime(at.ref, at.refDay)}`;
    }
    const note = at.status === "stop"
      ? (at.kind === "origin" ? "始发" : at.kind === "dest" ? "终到"
        : `停 ${dwellMinutes(at.arr, at.dep, at.arrDay, at.depDay)} 分`)
      : (at.prev && at.next ? `${at.prev} — ${at.next}` : "");
    const selected = state.selected === train.code ? " selected" : "";
    const emu = formatEmu(train.emu);
    const shownCode = displayCode(train);
    return `
      <article class="train-card${selected}" data-code="${train.code}" tabindex="0" role="button" aria-label="${shownCode} ${train.origin}到${train.dest}，${at.station}${statusText}">
        <div class="card-top">
          <div class="code-block">
            <div class="code${shownCode.length > 12 ? " code-long" : ""}">${shownCode}</div>
            ${trainTagsHTML(train)}
          </div>
          <div class="od">${train.origin} <span class="t">${fmtTime(train.originTime, train.originDay)}</span><span class="arrow">→</span>${train.dest} <span class="t">${fmtTime(train.destTime, train.destDay)}</span></div>
        </div>
        <div class="card-mid">
          <div class="station-line">
            <span class="dot ${dotClass}"></span>
            <span>${at.station}</span>
            <span class="status-label">${statusText}</span>
          </div>
          <div class="time-line">${timeHTML}</div>
        </div>
        <div class="card-bottom">
          <span>${emu}</span>
          <span class="card-note${at.status === "pass" ? " crossing" : ""}">${note}</span>
        </div>
      </article>
    `;
  }

  function render() {
    const filtered = filteredTrains();
    const total = filtered.length;
    let stopCount = 0;
    filtered.forEach((t) => {
      const at = atFor(t, state.station);
      if (at && at.status === "stop") stopCount += 1;
    });
    const passCount = total - stopCount;
    let upCount = 0;
    let downCount = 0;
    let firstMinute = null;
    let lastMinute = null;
    filtered.forEach((t) => {
      if (t.dir === "up") upCount += 1;
      else if (t.dir === "down") downCount += 1;
      const ref = sortRef(t);
      if (ref === null) return;
      if (firstMinute === null || ref < firstMinute) firstMinute = ref;
      if (lastMinute === null || ref > lastMinute) lastMinute = ref;
    });
    const firstLabel = firstMinute === null ? "—" : clockText(firstMinute);
    const lastLabel = lastMinute === null ? "—" : clockText(lastMinute);

    $("statTotal").textContent = `共 ${total} 趟`;
    $("statDetail").textContent = `停 ${stopCount} / 跨 ${passCount} · 上行 ${upCount} / 下行 ${downCount} · 首班 ${firstLabel} / 末班 ${lastLabel}`;
    $("mobileTotal").textContent = `共 ${total} 趟`;
    $("mobileDetail").textContent = `停 ${stopCount} / 跨 ${passCount}`;
    const liveStatus = $("liveStatus");
    if (liveStatus) {
      liveStatus.textContent = total
        ? `共 ${total} 趟，停 ${stopCount}，跨 ${passCount}`
        : "当前筛选没有车次";
    }
    $("stationLabel").textContent = state.station;
    $("mobileStationLabel").textContent = state.station;
    const nowButton = $("nowBtn");
    if (nowButton) {
      const isToday = state.date === todayKey();
      nowButton.disabled = !isToday;
      nowButton.setAttribute("aria-disabled", String(!isToday));
      nowButton.title = isToday ? "跳到当前时刻" : "仅今天可用";
    }
    syncTimeLabels();
    syncDateLabels();
    refreshStationMenus();
    refreshLineStrip();
    renderNextBoard();

    const list = $("list");
    list.innerHTML = filtered.map(cardHTML).join("");
    const exact = exactTrainByQuery();
    const direct = $("emptyDirect");
    if (total === 0 && exact) {
      direct.hidden = false;
      direct.textContent = `打开 ${displayCode(exact)} 全程详情`;
      direct.dataset.code = exact.code;
    } else {
      direct.hidden = true;
      direct.textContent = "";
      delete direct.dataset.code;
    }
    $("empty").hidden = total > 0;
    list.hidden = total === 0;
  }

  $("list").addEventListener("click", (event) => {
    const card = event.target.closest(".train-card");
    if (!card || !card.dataset.code) return;
    openDrawer(card.dataset.code, { fresh: true });
  });
  $("list").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest(".train-card");
    if (!card || !card.dataset.code) return;
    event.preventDefault();
    openDrawer(card.dataset.code, { fresh: true });
  });

  function badgeText(item) {
    if (item.status === "origin") return "始发";
    if (item.status === "dest") return "终到";
    if (item.status === "stop") return `停 ${dwellMinutes(item.arr, item.dep, item.arrDay, item.depDay)} 分`;
    return "跨站";
  }

  function stationEntryMinute(at) {
    if (at.status === "stop" || at.status === "dest") return dayMin(at.arr, at.arrDay);
    if (at.status === "pass") return passMinutes(at);
    return null;
  }

  function stationExitMinute(at) {
    if (at.status === "stop" || at.status === "origin") return dayMin(at.dep, at.depDay);
    if (at.status === "pass") return passMinutes(at);
    return null;
  }

  function segmentHTML(fromStation, toStation, index) {
    if (!fromStation) return "";
    const from = stationExitMinute(fromStation);
    const to = stationEntryMinute(toStation);
    if (from === null || to === null || to < from) return "";
    const run = to - from;
    const fromKm = STATION_KM[fromStation.station];
    const toKm = STATION_KM[toStation.station];
    const km = (typeof fromKm === "number" && typeof toKm === "number") ? Math.abs(toKm - fromKm) : null;
    const approx = fromStation.status === "pass" || toStation.status === "pass";
    const runText = Math.abs(run - Math.round(run)) < 0.05 ? String(Math.round(run)) : run.toFixed(1);
    return `<div class="tl-seg" data-seg="${index}"><span aria-hidden="true"></span><div class="tl-seg-rail"></div><div class="tl-seg-body">运行${approx ? "约" : ""} ${runText} 分${km === null ? "" : `，${km} km`}</div></div>`;
  }

  function timelineHTML(train) {
    return train.timeline.map((item, index) => {
      let mainTime = "";
      let subTime = "";
      let detail = "";
      if (item.status === "origin") {
        mainTime = fmtTime(item.dep, item.depDay);
        subTime = "始发";
      } else if (item.status === "dest") {
        mainTime = fmtTime(item.arr, item.arrDay);
        subTime = "终到";
      } else if (item.status === "pass") {
        mainTime = fmtTime(item.ref, item.refDay);
        subTime = item.ref ? "预计跨越" : "跨越";
        detail = item.ref ? "" : "时刻未知";
      } else {
        mainTime = fmtTime(item.arr, item.arrDay);
        subTime = fmtTime(item.dep, item.depDay);
      }
      const dotClass = item.status === "pass" ? "pass"
        : (item.status === "origin" || item.status === "dest" ? "terminal" : "stop");
      const isQueryStation = item.station === state.station;
      return `
        <div class="tl-row${isQueryStation ? " is-query-station" : ""}"${isQueryStation ? ' aria-current="true"' : ""}>
          <div class="tl-time">
            <span class="main">${mainTime}</span>
            <span class="sub">${subTime}</span>
          </div>
          <div class="tl-rail"><span class="tl-dot ${dotClass}"></span></div>
          <div class="tl-body">
            <div class="tl-station">${item.station}<span class="tl-badge">${badgeText(item)}</span></div>
            ${detail ? `<div class="tl-sub">${detail}</div>` : ""}
          </div>
        </div>
        ${index < train.timeline.length - 1 ? segmentHTML(item, train.timeline[index + 1], index) : ""}
      `;
    }).join("");
  }

  function layoutTimelineSegments() {
    const timeline = $("timeline");
    const rows = [...timeline.querySelectorAll(".tl-row")];
    const segs = [...timeline.querySelectorAll(".tl-seg")];
    if (!rows.length || !segs.length) return;
    const timelineRect = timeline.getBoundingClientRect();
    segs.forEach((seg) => {
      seg.querySelector(".tl-seg-body").style.transform = "none";
    });
    segs.forEach((seg) => {
      const index = Number(seg.dataset.seg);
      const fromRow = rows[index];
      const toRow = rows[index + 1];
      if (!fromRow || !toRow) return;
      const fromDot = fromRow.querySelector(".tl-dot").getBoundingClientRect();
      const toDot = toRow.querySelector(".tl-dot").getBoundingClientRect();
      const midpoint = ((fromDot.top + fromDot.height / 2) + (toDot.top + toDot.height / 2)) / 2 - timelineRect.top;
      const body = seg.querySelector(".tl-seg-body");
      const bodyHeight = body.getBoundingClientRect().height;
      const sourceBottom = fromRow.querySelector(".tl-body").getBoundingClientRect().bottom - timelineRect.top;
      const destTop = toRow.getBoundingClientRect().top - timelineRect.top;
      const minCenter = sourceBottom + bodyHeight / 2 + 2;
      const maxCenter = destTop - bodyHeight / 2 - 2;
      let target = midpoint;
      if (minCenter <= maxCenter) target = Math.min(Math.max(target, minCenter), maxCenter);
      const naturalCenter = body.getBoundingClientRect().top + bodyHeight / 2 - timelineRect.top;
      body.style.transform = `translateY(${target - naturalCenter}px)`;
      const bodyRect = body.getBoundingClientRect();
      const axisX = fromDot.left + fromDot.width / 2;
      body.style.setProperty("--seg-tick-left", `${axisX - bodyRect.left - 1}px`);
      body.style.setProperty("--seg-tick-width", `${Math.max(2, bodyRect.left - axisX + 1)}px`);
    });
  }

  let drawerHistoryActive = false;
  let closingHistory = false;
  let lastDrawerCloseAt = 0;
  let drawerStack = [];

  function renderDrawerBack() {
    const button = $("drawerBack");
    if (drawerStack.length <= 1) {
      button.hidden = true;
      button.textContent = "";
      delete button.dataset.code;
      return;
    }
    const code = drawerStack[drawerStack.length - 2];
    const train = TRAINS.find((item) => item.code === code || (item.aliases || []).includes(code));
    if (!train) {
      button.hidden = true;
      button.textContent = "";
      delete button.dataset.code;
      return;
    }
    button.hidden = false;
    button.innerHTML = `<span aria-hidden="true">←</span><span>返回 ${displayCode(train)}</span>`;
    button.dataset.code = train.code;
  }

  function openDrawer(code, options = {}) {
    const train = TRAINS.find((t) => t.code === code || (t.aliases || []).includes(code));
    if (!train) return;
    const drawer = $("drawer");
    const wasOpen = drawer.classList.contains("open");
    if (!wasOpen) {
      drawerStack = [train.code];
      drawerHistoryActive = true;
      history.pushState({ drawer: true, depth: 1 }, "");
    } else if (options.fresh) {
      drawerStack = [train.code];
      if (drawerHistoryActive) {
        history.replaceState({ drawer: true, depth: 1 }, "");
      } else {
        drawerHistoryActive = true;
        history.pushState({ drawer: true, depth: 1 }, "");
      }
    } else if (!options.fromBack) {
      const current = drawerStack[drawerStack.length - 1];
      if (current !== train.code) {
        drawerStack.push(train.code);
        if (drawerHistoryActive) {
          history.pushState({ drawer: true, depth: drawerStack.length }, "");
        }
      }
    } else if (!drawerStack.length) {
      drawerStack = [train.code];
    }
    state.selected = train.code;
    render();

    const drawerCode = displayCode(train);
    $("drawerCode").textContent = drawerCode;
    $("drawerCode").classList.toggle("long", drawerCode.length > 12);
    $("drawerOd").innerHTML = `${train.origin} <span class="t">${fmtTime(train.originTime, train.originDay)}</span><span class="arrow">→</span>${train.dest} <span class="t">${fmtTime(train.destTime, train.destDay)}</span>`;
    $("drawerEmu").textContent = formatEmu(train.emu);
    $("drawerOps").innerHTML = drawerOpsHTML(train);
    const meetListEl = $("meetList");
    if (meetListEl) {
      meetListEl.hidden = true;
      meetListEl.dataset.code = "";
      meetListEl.innerHTML = "";
    }
    $("drawerMeetBtn").classList.remove("open");
    $("drawerMeetBtn").setAttribute("aria-expanded", "false");
    $("meetCount").textContent = "";
    $("timeline").innerHTML = timelineHTML(train);
    renderMeetPanel(train);
    drawer.scrollTop = 0;
    $("drawerBody").scrollTop = 0;
    renderDrawerBack();

    drawer.classList.add("open");
    drawer.inert = false;
    drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    requestAnimationFrame(layoutTimelineSegments);
    setTimeout(() => $("drawerClose").focus(), 60);
  }

  function refreshDrawerForStation() {
    if (!state.selected || !$("drawer").classList.contains("open")) return;
    const current = TRAINS.find((train) =>
      train.code === state.selected || (train.aliases || []).includes(state.selected)
    );
    if (current) openDrawer(current.code, { fromBack: true });
  }

  function closeDrawer(fromPop = false) {
    const fromPopState = fromPop === true;
    const drawer = $("drawer");
    const wasOpen = drawer.classList.contains("open");
    const depth = drawerStack.length;
    const closingCode = state.selected;
    drawer.classList.remove("open");
    drawer.inert = true;
    drawer.setAttribute("aria-hidden", "true");
    document.body.classList.remove("drawer-open");
    state.selected = null;
    drawerStack = [];
    renderDrawerBack();
    render();
    if (wasOpen) {
      const backToCard = closingCode
        ? [...document.querySelectorAll(".train-card")].find((card) => card.dataset.code === closingCode)
        : null;
      const target = backToCard || $("results");
      if (target) target.focus({ preventScroll: true });
    }
    if (!fromPopState && wasOpen && drawerHistoryActive) {
      drawerHistoryActive = false;
      if (depth > 0) {
        closingHistory = true;
        lastDrawerCloseAt = Date.now();
        history.go(-depth);
      }
    } else if (fromPopState) {
      drawerHistoryActive = false;
    }
  }

  window.addEventListener("popstate", (event) => {
    const drawer = $("drawer");
    if (!drawer.classList.contains("open")) {
      closingHistory = false;
      return;
    }
    const stateIsDrawer = Boolean(event.state && event.state.drawer);
    if (stateIsDrawer) {
      if (drawerStack.length > 1) {
        drawerStack.pop();
        openDrawer(drawerStack[drawerStack.length - 1], { fromBack: true });
      }
      return;
    }
    if (closingHistory && Date.now() - lastDrawerCloseAt < 3000) {
      closingHistory = false;
      drawerHistoryActive = true;
      history.pushState({ drawer: true, depth: drawerStack.length || 1 }, "");
      return;
    }
    closingHistory = false;
    drawerHistoryActive = false;
    closeDrawer(true);
  });

  window.addEventListener("resize", () => {
    if ($("drawer").classList.contains("open")) layoutTimelineSegments();
    scrollLineStripToActive();
    if (!$("dateMenu").hidden || $("stationMenu").classList.contains("open")) layoutFilterMenus();
    if (!$("timeMenu").hidden) layoutTimeMenu();
  });

  function buildStationMenus() {
    const html = STATIONS.map((station) =>
      `<button type="button" class="station-option${station === state.station ? " active" : ""}" data-station="${station}">${station}</button>`
    ).join("");
    $("stationList").innerHTML = html;
    $("mobileStationList").innerHTML = html;
    [$("stationList"), $("mobileStationList")].forEach((list) => {
      list.querySelectorAll(".station-option").forEach((button) => {
        button.addEventListener("click", () => setStation(button.dataset.station));
      });
    });
  }

  function refreshStationMenus() {
    [$("stationList"), $("mobileStationList")].forEach((list) => {
      list.querySelectorAll(".station-option").forEach((button) => {
        button.classList.toggle("active", button.dataset.station === state.station);
      });
    });
  }

  function buildLineStrip() {
    const track = $("lineTrack");
    if (!track) return;
    track.innerHTML = STATIONS.map((station) => {
      const km = STATION_KM[station];
      const kmText = Number.isFinite(km) ? String(km) : "";
      return `<button type="button" class="line-station${station === state.station ? " active" : ""}" data-station="${station}" title="${station} · 里程 ${kmText || "—"} km">
        <span class="line-km">${kmText}</span><span class="line-dot" aria-hidden="true"></span><span class="line-name">${station}</span>
      </button>`;
    }).join("");
    track.querySelectorAll(".line-station").forEach((button) => {
      button.addEventListener("click", () => setStation(button.dataset.station));
    });
    const strip = $("lineStrip");
    if (strip) strip.hidden = false;
  }

  function refreshLineStrip(scroll = false) {
    const track = $("lineTrack");
    if (!track) return;
    track.querySelectorAll(".line-station").forEach((button) => {
      button.classList.toggle("active", button.dataset.station === state.station);
    });
    if (scroll) scrollLineStripToActive();
  }

  function scrollLineStripToActive() {
    const scroll = $("lineScroll");
    const track = $("lineTrack");
    if (!scroll || !track) return;
    const active = track.querySelector(".line-station.active");
    if (!active) return;
    const left = active.offsetLeft - (scroll.clientWidth - active.offsetWidth) / 2;
    scroll.scrollLeft = Math.max(0, left);
  }

  function prefetchDate(dateKey, high = false) {
    if (!dateKey) return;
    const conn = navigator.connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ""))) return;
    const tag = dateKey.replace(/-/g, "");
    if (!/^\d{8}$/.test(tag) || tag === DATA_DATE.replace(/-/g, "")) return;
    if (document.querySelector(`link[data-prefetch-date="${tag}"]`)) return;
    const page = document.createElement("link");
    page.rel = "prefetch";
    page.href = `./jinghu_${tag}.html`;
    page.dataset.prefetchDate = tag;
    if (high) page.setAttribute("fetchpriority", "high");
    document.head.appendChild(page);
    const data = document.createElement("link");
    data.rel = "prefetch";
    data.href = `./DATA_${tag}.js`;
    data.dataset.prefetchDate = `${tag}-data`;
    if (high) data.setAttribute("fetchpriority", "high");
    document.head.appendChild(data);
  }

  function prefetchDateParts(year, month, day, high = false) {
    const days = availableDays(year, month);
    if (!days.length) return;
    const targetDay = days.includes(day) ? day : nearestDay(days, day);
    const key = `${year}-${pad2(month)}-${pad2(targetDay)}`;
    if (DATA_DATES.includes(key)) prefetchDate(key, high);
  }

  function prefetchStep(delta) {
    const index = DATA_DATES.indexOf(state.date);
    prefetchDate(DATA_DATES[index + delta]);
  }

  function prefetchNearbyDates() {
    const index = DATA_DATES.indexOf(state.date);
    prefetchDate(DATA_DATES[index - 1]);
    prefetchDate(DATA_DATES[index + 1]);
  }

  function setStation(station) {
    if (!STATIONS.includes(station)) return;
    if (state.station === station) {
      refreshLineStrip(false);
      return;
    }
    state.station = station;
    render();
    refreshLineStrip(true);
    refreshDrawerForStation();
  }

  function openStationMenu(menu, button, search) {
    if (menu === $("stationMenu")) layoutFilterMenus();
    closeStationMenus();
    menu.classList.add("open");
    button.setAttribute("aria-expanded", "true");
    search.value = "";
    filterStationList(search.value);
    const list = menu.querySelector(".station-list");
    const active = list && list.querySelector(".station-option.active");
    if (active) {
      const ar = active.getBoundingClientRect();
      const lr = list.getBoundingClientRect();
      list.scrollTop += ar.top - lr.top - (lr.height - ar.height) / 2;
    }
    setTimeout(() => {
      search.focus();
      updateTimeScrollbars();
    }, 40);
  }

  function closeStationMenus() {
    $("stationMenu").classList.remove("open");
    $("mobileStationMenu").classList.remove("open");
    $("stationBtn").setAttribute("aria-expanded", "false");
    $("mobileStationBtn").setAttribute("aria-expanded", "false");
  }

  function filterStationList(query) {
    const normalized = query.trim().toLowerCase();
    [$("stationList"), $("mobileStationList")].forEach((list) => {
      list.querySelectorAll(".station-option").forEach((button) => {
        button.hidden = normalized && !button.dataset.station.toLowerCase().includes(normalized);
      });
    });
    updateTimeScrollbars();
  }

  function openTrainPrefixMenu() {
    closeStationMenus();
    closeDateMenu();
    $("trainPrefixMenu").classList.add("open");
    $("trainPrefixBtn").setAttribute("aria-expanded", "true");
  }

  function closeTrainPrefixMenu() {
    $("trainPrefixMenu").classList.remove("open");
    $("trainPrefixBtn").setAttribute("aria-expanded", "false");
  }

  function syncTrainTypeUI() {
    const chips = $("trainTypeChips");
    const menu = $("trainPrefixMenu");
    if (!chips || !menu) return;
    ALL_TRAIN_TYPES.forEach((type) => {
      if (!chips.querySelector(`.chip[data-value="${type}"]`)) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.dataset.value = type;
        chip.setAttribute("aria-pressed", "true");
        chip.textContent = type;
        chips.appendChild(chip);
      }
      if (!menu.querySelector(`.station-option[data-prefix="${type}"]`)) {
        const opt = document.createElement("button");
        opt.type = "button";
        opt.className = "station-option";
        opt.dataset.prefix = type;
        opt.textContent = type;
        menu.appendChild(opt);
      }
    });
    chips.querySelectorAll(".chip").forEach((button) => {
      const active = state.trainTypes.has(button.dataset.value);
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $("trainPrefixLabel").textContent = state.trainPrefix;
    menu.querySelectorAll(".station-option").forEach((button) => {
      button.classList.toggle("active", button.dataset.prefix === state.trainPrefix);
    });
  }

  function setTrainPrefix(prefix) {
    state.trainPrefix = prefix;
    state.trainNumber = "";
    state.trainDraft = "";
    state.trainTypes.add(prefix);
    $("trainPrefixLabel").textContent = prefix;
    $("trainNumber").value = "";
    $("trainPrefixMenu").querySelectorAll(".station-option").forEach((button) => {
      button.classList.toggle("active", button.dataset.prefix === prefix);
    });
    $("trainTypeChips").querySelectorAll(".chip").forEach((button) => {
      button.classList.toggle("active", state.trainTypes.has(button.dataset.value));
    });
    closeTrainPrefixMenu();
    render();
  }

  function applyTrainNumber() {
    const input = $("trainNumber");
    const value = input.value.replace(/[^0-9]/g, "").slice(0, 4);
    input.value = value;
    state.trainDraft = value;
    state.trainNumber = value;
    render();
    const exact = exactTrainByQuery();
    if (exact && !filteredTrains().some((train) => train.code === exact.code)) {
      openDrawer(exact.code);
    }
  }

  function setSegmentActive(container, value) {
    container.querySelectorAll("button").forEach((button) => {
      const active = value instanceof Set ? value.has(button.dataset.value) : button.dataset.value === value;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function toggleSegment(container, stateKey, value) {
    const selected = state[stateKey];
    if (selected.has(value)) selected.delete(value);
    else selected.add(value);
    setSegmentActive(container, selected);
    scheduleRender();
  }

  function setSortOrder(order) {
    state.sortOrder = order === "desc" ? "desc" : "asc";
    const asc = state.sortOrder === "asc";
    $("sortAscBtn").classList.toggle("active", asc);
    $("sortDescBtn").classList.toggle("active", !asc);
    $("sortAscBtn").setAttribute("aria-pressed", String(asc));
    $("sortDescBtn").setAttribute("aria-pressed", String(!asc));
    scheduleRender();
  }

  $("sortAscBtn").addEventListener("click", () => setSortOrder("asc"));
  $("sortDescBtn").addEventListener("click", () => setSortOrder("desc"));

  $("dateBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    if (!$("dateMenu").hidden) closeDateMenu();
    else openDateMenu();
  });
  $("datePrevBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    stepDate(-1);
  });
  $("dateNextBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    stepDate(1);
  });
  ["pointerenter", "focus"].forEach((evt) => {
    $("datePrevBtn").addEventListener(evt, () => prefetchStep(-1), { passive: true });
    $("dateNextBtn").addEventListener(evt, () => prefetchStep(1), { passive: true });
  });
  $("dateMenuClose").addEventListener("click", (event) => {
    const tag = `${dateYear}${pad2(dateMonth)}${pad2(dateDay)}`;
    const target = `${dateYear}-${pad2(dateMonth)}-${pad2(dateDay)}`;
    if (tag !== DATA_DATE.replace(/-/g, "")) {
      prefetchDateParts(dateYear, dateMonth, dateDay, true);
      event.currentTarget.disabled = true;
      event.currentTarget.textContent = "正在加载…";
      location.href = "./jinghu_" + tag + ".html";
      return;
    }
    state.date = target;
    syncDateLabels();
    closeDateMenu();
  });

  $("stationBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    closeTrainPrefixMenu();
    closeDateMenu();
    const menu = $("stationMenu");
    if (menu.classList.contains("open")) closeStationMenus();
    else openStationMenu(menu, $("stationBtn"), $("stationSearch"));
  });

  $("mobileStationBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    closeTrainPrefixMenu();
    closeDateMenu();
    const menu = $("mobileStationMenu");
    if (menu.classList.contains("open")) closeStationMenus();
    else openStationMenu(menu, $("mobileStationBtn"), $("mobileStationSearch"));
  });

  $("stationSearch").addEventListener("input", (event) => filterStationList(event.target.value));
  $("mobileStationSearch").addEventListener("input", (event) => filterStationList(event.target.value));
  $("stationMenuClose").addEventListener("click", closeStationMenus);
  $("mobileStationMenuClose").addEventListener("click", closeStationMenus);

  $("trainPrefixBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    if ($("trainPrefixMenu").classList.contains("open")) closeTrainPrefixMenu();
    else openTrainPrefixMenu();
  });

  $("trainPrefixMenu").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-prefix]");
    if (!button) return;
    setTrainPrefix(button.dataset.prefix);
  });

  $("trainNumber").addEventListener("input", (event) => {
    const value = event.target.value.replace(/[^0-9]/g, "").slice(0, 4);
    event.target.value = value;
    state.trainDraft = value;
    state.trainNumber = value;
    scheduleRender();
  });

  $("trainNumber").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyTrainNumber();
    }
  });

  $("trainConfirm").addEventListener("click", applyTrainNumber);
  $("trainClear").addEventListener("click", () => {
    const input = $("trainNumber");
    input.value = "";
    state.trainDraft = "";
    state.trainNumber = "";
    render();
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".station-picker")) closeStationMenus();
    if (!event.target.closest(".train-prefix-picker")) closeTrainPrefixMenu();
    if (!event.target.closest(".date-field")) closeDateMenu();
    if (!event.target.closest(".time-field")) closeTimePicker();
  });

  $("directionSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    toggleSegment($("directionSeg"), "direction", button.dataset.value);
  });

  $("stopSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    toggleSegment($("stopSeg"), "stopType", button.dataset.value);
  });

  $("benchmarkSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    toggleSegment($("benchmarkSeg"), "benchmarkFilter", button.dataset.value);
  });

  $("lineSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    toggleSegment($("lineSeg"), "lineFilter", button.dataset.value);
  });

  $("trainTypeChips").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    const value = button.dataset.value;
    if (state.trainTypes.has(value)) state.trainTypes.delete(value);
    else state.trainTypes.add(value);
    button.classList.toggle("active", state.trainTypes.has(value));
    button.setAttribute("aria-pressed", String(state.trainTypes.has(value)));
    if (state.trainTypes.size === 0) {
      scheduleRender();
    } else if (!state.trainTypes.has(state.trainPrefix)) {
      setTrainPrefix([...state.trainTypes][0]);
    } else {
      scheduleRender();
    }
  });

  $("timeStartBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    openTimePicker("start");
  });
  $("timeEndBtn").addEventListener("click", (event) => {
    event.stopPropagation();
    openTimePicker("end");
  });
  $("timeMenuClose").addEventListener("click", closeTimePicker);

  $("allDayBtn").addEventListener("click", () => {
    const parts = state.date.split("-").map(Number);
    dateYear = parts[0];
    dateMonth = parts[1];
    dateDay = parts[2];
    buildDayList();
    markDateOptions();
    syncDateLabels();
    state.start = "00:00";
    state.end = "23:59";
    syncTimeLabels();
    closeTimePicker();
    render();
  });

  $("nowBtn").addEventListener("click", () => {
    const now = new Date();
    const parts = state.date.split("-").map(Number);
    dateYear = parts[0];
    dateMonth = parts[1];
    dateDay = parts[2];
    buildDayList();
    markDateOptions();
    syncDateLabels();
    state.start = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    state.end = "23:59";
    syncTimeLabels();
    closeDateMenu();
    closeTimePicker();
    render();
  });

  $("nextBoard").addEventListener("click", (event) => {
    const item = event.target.closest(".next-item");
    if (item) openDrawer(item.dataset.code);
  });

  $("resetBtn").addEventListener("click", resetFilters);
  $("emptyReset").addEventListener("click", resetFilters);

  function resetFilters() {
    state.date = defaultDate();    state.station = "南京南";
    state.direction = new Set(["up", "down"]);
    state.trainTypes = new Set(ALL_TRAIN_TYPES);
    state.stopType = new Set(["stop", "pass"]);
    state.benchmarkFilter = new Set(["great", "benchmark", "non"]);
    state.lineFilter = new Set(["本线", "跨线"]);
    state.start = "00:00";
    state.end = "23:59";
    state.sortOrder = "asc";
    $("sortAscBtn").classList.add("active");
    $("sortDescBtn").classList.remove("active");
    $("sortAscBtn").setAttribute("aria-pressed", "true");
    $("sortDescBtn").setAttribute("aria-pressed", "false");
    state.trainPrefix = DEFAULT_PREFIX;
    state.trainNumber = "";
    state.trainDraft = "";
    const resetDateParts = state.date.split("-").map(Number);
    dateYear = resetDateParts[0];
    dateMonth = resetDateParts[1];
    dateDay = resetDateParts[2];
    buildDayList();
    markDateOptions();
    syncDateLabels();
    syncTimeLabels();
    closeDateMenu();
    closeTimePicker();
    closeTrainPrefixMenu();
    setSegmentActive($("directionSeg"), state.direction);
    setSegmentActive($("stopSeg"), state.stopType);
    setSegmentActive($("benchmarkSeg"), state.benchmarkFilter);
    setSegmentActive($("lineSeg"), state.lineFilter);
    $("trainTypeChips").querySelectorAll(".chip").forEach((button) => {
      button.classList.add("active");
      button.setAttribute("aria-pressed", "true");
    });
    $("trainPrefixLabel").textContent = DEFAULT_PREFIX;
    $("trainPrefixMenu").querySelectorAll(".station-option").forEach((button) => {
      button.classList.toggle("active", button.dataset.prefix === DEFAULT_PREFIX);
    });
    $("trainNumber").value = "";
    refreshStationMenus();
    closeStationMenus();
    const resetTag = state.date.replace(/-/g, "");
    if (resetTag !== DATA_DATE.replace(/-/g, "")) {
      location.href = "./jinghu_" + resetTag + ".html";
      return;
    }
    render();
  }

  $("filterToggle").addEventListener("click", () => {
    const card = $("controlCard");
    const open = card.classList.toggle("filter-open");
    $("filterToggle").classList.toggle("active", open);
    $("filterToggle").textContent = open ? "收起" : "筛选";
    $("filterToggle").setAttribute("aria-expanded", String(open));
  });

  $("drawerClose").addEventListener("click", () => closeDrawer(false));
  $("drawerBack").addEventListener("click", () => {
    const code = $("drawerBack").dataset.code;
    if (!code) return;
    if (drawerHistoryActive && drawerStack.length > 1) {
      history.back();
      return;
    }
    drawerStack.pop();
    openDrawer(code, { fromBack: true });
  });
  $("emptyDirect").addEventListener("click", () => {
    const code = $("emptyDirect").dataset.code;
    if (code) openDrawer(code, { fresh: true });
  });
  $("drawer").addEventListener("click", (event) => {
    const button = event.target.closest(".ops-code[data-code]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    openDrawer(button.dataset.code);
  });
  $("drawerMeetBtn").addEventListener("click", () => {
    const listEl = $("meetList");
    if (!listEl || !state.selected) return;
    const opening = listEl.hidden;
    listEl.hidden = !opening;
    if (opening) {
      const row = listEl.querySelector(".meet-row");
      if (row) listEl.style.maxHeight = `${row.offsetHeight * 5 + 2}px`;
    }
    $("drawerMeetBtn").classList.toggle("open", opening);
    $("drawerMeetBtn").setAttribute("aria-expanded", String(opening));
  });
  let meetAccum = 0;
  $("meetList").addEventListener("wheel", (event) => {
    const listEl = $("meetList");
    if (listEl.hidden || !event.deltaY) return;
    if (listEl.scrollHeight <= listEl.clientHeight) return;
    event.preventDefault();
    event.stopPropagation();
    meetAccum += event.deltaY;
    const threshold = event.deltaMode === 1 ? 3 : event.deltaMode === 2 ? 1 : 40;
    if (Math.abs(meetAccum) < threshold) return;
    const direction = meetAccum > 0 ? 1 : -1;
    meetAccum = 0;
    const rowH = listEl.querySelector(".meet-row")?.offsetHeight || 30;
    listEl.style.maxHeight = `${rowH * 5 + 2}px`;
    const maxTop = Math.max(0, listEl.scrollHeight - listEl.clientHeight);
    const target = Math.round((listEl.scrollTop + direction * rowH * 3) / rowH) * rowH;
    listEl.scrollTop = Math.max(0, Math.min(maxTop, target));
  }, { passive: false });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if ($("drawer").classList.contains("open")) closeDrawer();
      closeStationMenus();
      closeTrainPrefixMenu();
      closeDateMenu();
      closeTimePicker();
    }
    if (event.key === "Tab" && $("drawer").classList.contains("open")) {
      const drawer = $("drawer");
      const focusables = [...drawer.querySelectorAll('button:not([disabled]):not([hidden]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden");
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!drawer.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  $("lineScroll").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const scroll = $("lineScroll");
    if (event.key === "ArrowLeft") scroll.scrollLeft -= 132;
    else if (event.key === "ArrowRight") scroll.scrollLeft += 132;
    else if (event.key === "Home") scroll.scrollLeft = 0;
    else scroll.scrollLeft = scroll.scrollWidth;
    event.preventDefault();
  });

  const query = new URLSearchParams(location.search);
  const initialStation = query.get("station");
  if (initialStation && STATIONS.includes(initialStation)) state.station = initialStation;
  const datesRefresh = refreshDates();
  buildStationMenus();
  buildLineStrip();
  [$("stationList"), $("mobileStationList")].forEach(bindStationWheel);
  refreshStationMenus();
  buildTimeLists();
  syncTimeLabels();
  syncTrainTypeUI();
  buildDateLists();
  syncDateLabels();
  updateDataNotice();
  render();
  scrollLineStripToActive();
  setTimeout(scrollLineStripToActive, 120);
  datesRefresh.then((changed) => {
    if (!changed) return;
    buildMonthList();
    buildDayList();
    syncDateLabels();
    updateDataNotice();
    render();
    scrollLineStripToActive();
  });
  initEmuRefresh().catch(() => {});
  if ("requestIdleCallback" in window) {
    requestIdleCallback(prefetchNearbyDates, { timeout: 2200 });
  } else {
    setTimeout(prefetchNearbyDates, 1200);
  }
  const initialOpen = query.get("open");
  if (initialOpen) openDrawer(initialOpen, { fresh: true });

})();

(function(){
  "use strict";
  const dialog = document.getElementById("helpDialog");
  const openBtn = document.getElementById("helpBtn");
  const closeBtn = document.getElementById("helpClose");
  if (!dialog || !openBtn) return;
  const KEY = "jinghu_help_seen_v1";

  function markSeen(){
    try { localStorage.setItem(KEY, "1"); } catch (e) {}
  }
  function openHelp(){
    if (dialog.open) return;
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    document.body.classList.add("help-open");
    if (closeBtn) closeBtn.focus();
  }
  function closeHelp(){
    if (typeof dialog.close === "function" && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
      document.body.classList.remove("help-open");
      markSeen();
    }
  }

  openBtn.addEventListener("click", openHelp);
  if (closeBtn) closeBtn.addEventListener("click", closeHelp);
  dialog.addEventListener("close", function(){
    document.body.classList.remove("help-open");
    markSeen();
  });
  dialog.addEventListener("click", function(event){
    if (event.target === dialog) closeHelp();
  });

  let seen = false;
  try { seen = localStorage.getItem(KEY) === "1"; } catch (e) {}
  const params = new URLSearchParams(location.search);
  const helpParam = params.get("help");
  if (helpParam === "1" || (!seen && helpParam !== "0" && !params.get("open"))) {
    setTimeout(openHelp, 650);
  }
})();

(function(){
  "use strict";
  const KEY = "jinghu_theme";
  const MODES = ["auto", "light", "dark"];
  const LABELS = { auto: "自动", light: "浅色", dark: "深色" };
  const root = document.documentElement;
  const meta = document.getElementById("themeColorMeta");
  const btn = document.getElementById("themeBtn");
  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let mode = "auto";
  try {
    const saved = localStorage.getItem(KEY);
    if (MODES.includes(saved)) mode = saved;
  } catch (e) {}

  function resolveTheme() {
    if (mode === "dark") return "dark";
    if (mode === "light") return "light";
    return mq && mq.matches ? "dark" : "light";
  }

  function applyTheme() {
    const resolved = resolveTheme();
    root.dataset.theme = mode;
    root.dataset.resolved = resolved;
    if (meta) meta.content = resolved === "dark" ? "#0E1411" : "#F3F4F0";
    if (btn) {
      const next = LABELS[MODES[(MODES.indexOf(mode) + 1) % MODES.length]];
      const label = `主题：${LABELS[mode]}（点击切换${next}）`;
      btn.title = label;
      btn.setAttribute("aria-label", label);
    }
  }

  if (btn) {
    btn.addEventListener("click", () => {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      try { localStorage.setItem(KEY, mode); } catch (e) {}
      applyTheme();
    });
  }
  if (mq) {
    const onSystemChange = () => { if (mode === "auto") applyTheme(); };
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }
  applyTheme();
})();
