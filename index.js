const PREFIX = "160924737";
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxYexY1zp1rGRpdkjDWjNDHjWmYoe2W07DKOW7_P6K2Nva4j40ltDy8t-dc1Fgo0-W0HQ/exec";

const SYNC_INTERVAL_MS = 1000; // 1-second real-time sync

let currentTab = 'paid';
let isLoading = false;
let isSyncing = false;
let isWriting = false;
let rawDataset = [];
let lastDataHash = "";
let activeModalStudent = null;
let activeSearchHT = null;
let isTableOpen = true;
let syncTimerId = null;

document.addEventListener("DOMContentLoaded", () => {
  lucide.createIcons();
  fetchSheetData(false);
  startRealtimeSync();

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopRealtimeSync();
    } else {
      fetchSheetData(true);
      startRealtimeSync();
    }
  });
});

function startRealtimeSync() {
  if (syncTimerId) clearInterval(syncTimerId);
  syncTimerId = setInterval(() => {
    if (!document.hidden && !isSyncing && !isWriting) {
      fetchSheetData(true);
    }
  }, SYNC_INTERVAL_MS);
}

function stopRealtimeSync() {
  if (syncTimerId) {
    clearInterval(syncTimerId);
    syncTimerId = null;
  }
}

function updateSyncStatus(state) {
  const dot = document.getElementById('liveSyncDot');
  const label = document.getElementById('liveSyncLabel');
  if (!dot || !label) return;

  if (state === 'writing') {
    dot.className = "w-2 h-2 rounded-full bg-amber-300 animate-ping";
    label.innerText = "Saving...";
  } else if (state === 'error') {
    dot.className = "w-2 h-2 rounded-full bg-rose-400";
    label.innerText = "Retrying...";
  } else {
    dot.className = "w-2 h-2 rounded-full bg-emerald-400 animate-pulse";
    label.innerText = "Live Sync";
  }
}

function formatShortTimestamp(raw) {
  if (!raw || raw === "-" || raw === "N/A") return "-";
  const date = new Date(raw);
  if (isNaN(date.getTime())) return raw;

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[date.getMonth()];
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');

  return `${month} ${day}-${hours}:${mins}:${secs}`;
}

function getFormattedTimeSuffix() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}-${minutes}`;
}

function toggleMainTable() {
  const container = document.getElementById('tableContainer');
  isTableOpen = !isTableOpen;
  container.classList.toggle('hidden', !isTableOpen);
}

async function fetchSheetData(silent = false) {
  if (isSyncing) return;
  isSyncing = true;

  if (!silent) {
    isLoading = true;
    renderTable();
  }

  try {
    const cacheBuster = `${SCRIPT_URL}?t=${Date.now()}`;
    const res = await fetch(cacheBuster, { cache: "no-store" });
    const json = await res.json();

    if (json && json.status === "success" && Array.isArray(json.data)) {
      const nextHash = JSON.stringify(json.data);

      if (!isWriting) updateSyncStatus('ok');

      // Re-render only when Google Sheet data actually changes
      if (nextHash !== lastDataHash) {
        lastDataHash = nextHash;
        rawDataset = json.data;
        renderTable();

        // If a student card is open and user isn't typing in it, refresh live
        if (activeSearchHT) {
          const activeEl = document.activeElement;
          const isTypingInCard = activeEl && activeEl.id === 'searchVerifyAmountInput';
          if (!isTypingInCard) {
            renderSearchCard(activeSearchHT);
          }
        }
      }
    }
  } catch (err) {
    if (!isWriting) updateSyncStatus('error');
    console.error("Fetch error:", err);
  } finally {
    isSyncing = false;
    if (!silent) {
      isLoading = false;
      renderTable();
    }
  }
}

function isStudentDetained(student) {
  const attendance = parseFloat(student.attendance) || 0;
  const statusStr = String(student.status).trim();
  return attendance < 30 || (statusStr === '0' && (parseFloat(student.total) || 0) === 0);
}

function isStudentPaid(student) {
  return String(student.status).toLowerCase().trim() === 'paid';
}

function switchTab(tab) {
  currentTab = tab;
  const paidBtn = document.getElementById('tab-paid');
  const pendingBtn = document.getElementById('tab-pending');

  const activeClass = "flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm wood-btn";
  const inactiveClass = "flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition bg-[#faf6f0]/90 text-[#4a3520] hover:bg-[#f2eadc] border border-[#d6c8b4]";

  if (tab === 'paid') {
    paidBtn.className = activeClass;
    pendingBtn.className = inactiveClass;
  } else {
    pendingBtn.className = activeClass;
    paidBtn.className = inactiveClass;
  }

  isTableOpen = true;
  document.getElementById('tableContainer').classList.remove('hidden');
  renderTable();
}

function getFilteredData() {
  return rawDataset.filter(item => {
    const paid = isStudentPaid(item);
    return currentTab === 'paid' ? paid : !paid;
  });
}

function renderTable() {
  const thead = document.getElementById('tableHead');
  const tbody = document.getElementById('tableBody');
  const tfoot = document.getElementById('tableFooter');

  tbody.innerHTML = '';
  tfoot.innerHTML = '';

  if (currentTab === 'paid') {
    thead.innerHTML = `
      <tr>
        <th class="py-2.5 px-3 text-center w-12">S.No</th>
        <th class="py-2.5 px-3">Hall Ticket No</th>
        <th class="py-2.5 px-3 text-right">Attendance (%)</th>
        <th class="py-2.5 px-3 text-right">Condonation Fee (₹)</th>
        <th class="py-2.5 px-3 text-right">IXY Fee (₹)</th>
        <th class="py-2.5 px-3 text-right">Internship (₹)</th>
        <th class="py-2.5 px-3 text-right">Total Fee (₹)</th>
        <th class="py-2.5 px-3 text-center">Status</th>
        <th class="py-2.5 px-3 text-center">Mode</th>
        <th class="py-2.5 px-3">Timestamp</th>
      </tr>
    `;
  } else {
    thead.innerHTML = `
      <tr>
        <th class="py-2.5 px-3 text-center w-12">S.No</th>
        <th class="py-2.5 px-3">Hall Ticket No</th>
        <th class="py-2.5 px-3 text-right">Attendance (%)</th>
        <th class="py-2.5 px-3 text-right">Condonation Fee (₹)</th>
        <th class="py-2.5 px-3 text-right">IXY Fee (₹)</th>
        <th class="py-2.5 px-3 text-right">Internship (₹)</th>
        <th class="py-2.5 px-3 text-right">Total Fee (₹)</th>
      </tr>
    `;
  }

  const colSpanCount = currentTab === 'paid' ? 10 : 7;

  if (isLoading && rawDataset.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${colSpanCount}" class="py-10 text-center text-[#5c4632] font-medium">
          <div class="flex flex-col items-center gap-2">
            <i data-lucide="loader-2" class="w-7 h-7 animate-spin text-[#6b472a]"></i>
            <p>Loading real-time records from Google Sheet...</p>
          </div>
        </td>
      </tr>`;
    lucide.createIcons();
    return;
  }

  const filtered = getFilteredData();

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${colSpanCount}" class="py-10 text-center text-[#6b533b] font-medium">
          No ${currentTab} records found in Google Sheet.
        </td>
      </tr>`;
    return;
  }

  let grandTotal = 0;
  let onlineTotal = 0;
  let cashTotal = 0;

  filtered.forEach((item, index) => {
    const itemTotal = parseFloat(item.total) || 0;
    grandTotal += itemTotal;

    const modeStr = (item.mode || "").toLowerCase().trim();
    if (modeStr === 'online') {
      onlineTotal += itemTotal;
    } else if (modeStr === 'cash') {
      cashTotal += itemTotal;
    }

    const detained = isStudentDetained(item);
    const compactTime = formatShortTimestamp(item.timeStamp);

    const tr = document.createElement('tr');
    tr.className = "marble-table-row transition";

    if (currentTab === 'paid') {
      tr.innerHTML = `
        <td class="py-2.5 px-3 text-center font-medium text-[#7a634b]">${index + 1}</td>
        <td class="py-2.5 px-3 font-bold text-[#2c221a]">${item.hallTicketNo}</td>
        <td class="py-2.5 px-3 text-right font-medium ${item.attendance < 30 ? 'text-[#8c3b2b] font-bold' : item.attendance < 75 ? 'text-[#8a5a24] font-semibold' : 'text-[#4a3520]'}">${item.attendance}%</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.condonationFee || 0}</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.ixyFee || 0}</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.internship || 0}</td>
        <td class="py-2.5 px-3 text-right font-bold text-[#2c221a]">₹${itemTotal}</td>
        <td class="py-2.5 px-3 text-center">
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#edf3ec] text-[#355431] border border-[#bfd1bd]"><i data-lucide="check" class="w-3 h-3"></i> Paid</span>
        </td>
        <td class="py-2.5 px-3 text-center font-bold text-xs capitalize ${modeStr === 'cash' ? 'text-[#8a5a24]' : 'text-[#36596e]'}">${item.mode || '-'}</td>
        <td class="py-2.5 px-3 text-xs text-[#6b533b] font-mono">${compactTime}</td>
      `;
    } else {
      tr.innerHTML = `
        <td class="py-2.5 px-3 text-center font-medium text-[#7a634b]">${index + 1}</td>
        <td class="py-2.5 px-3 font-bold text-[#2c221a]">
          ${item.hallTicketNo}
          ${detained ? '<span class="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#f6e6e3] text-[#8c3b2b] border border-[#dfb8b0]">Detained</span>' : ''}
        </td>
        <td class="py-2.5 px-3 text-right font-medium ${item.attendance < 30 ? 'text-[#8c3b2b] font-bold' : item.attendance < 75 ? 'text-[#8a5a24] font-semibold' : 'text-[#4a3520]'}">${item.attendance}%</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.condonationFee || 0}</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.ixyFee || 0}</td>
        <td class="py-2.5 px-3 text-right text-[#4a3520]">₹${item.internship || 0}</td>
        <td class="py-2.5 px-3 text-right font-bold ${detained ? 'text-[#947d65]' : 'text-[#8a5a24] cursor-pointer hover:underline'}" ${!detained ? `onclick="openPaymentModal('${item.hallTicketNo}')"` : ''}>
          ₹${itemTotal} ${!detained ? '<span class="text-[10px] wood-btn px-2 py-0.5 rounded-md ml-1">Pay</span>' : ''}
        </td>
      `;
    }
    tbody.appendChild(tr);
  });

  if (currentTab === 'paid') {
    tfoot.innerHTML = `
      <tr>
        <td colspan="${colSpanCount}" class="py-3 px-3 text-center">
          <div class="flex flex-wrap items-center justify-center gap-4 text-xs sm:text-sm">
            <span>ONLINE TOTAL: <strong class="text-amber-200">₹${onlineTotal.toLocaleString('en-IN')}</strong></span>
            <span class="text-amber-200/50">|</span>
            <span>CASH TOTAL: <strong class="text-amber-200">₹${cashTotal.toLocaleString('en-IN')}</strong></span>
            <span class="text-amber-200/50">|</span>
            <span class="font-bold tracking-wide">GRAND TOTAL: <strong class="text-lg text-white">₹${grandTotal.toLocaleString('en-IN')}</strong></span>
          </div>
        </td>
      </tr>
    `;
  } else {
    tfoot.innerHTML = `
      <tr>
        <td colspan="${colSpanCount}" class="py-3 px-3 text-center">
          <div class="flex items-center justify-center gap-3">
            <span class="font-bold tracking-wide text-sm">TOTAL PENDING AMOUNT:</span>
            <span class="font-black text-lg text-white">₹${grandTotal.toLocaleString('en-IN')}</span>
          </div>
        </td>
      </tr>
    `;
  }

  lucide.createIcons();
}

function handleSearch(e) {
  e.preventDefault();
  const suffix = document.getElementById('rollSuffixInput').value.trim();

  if (!suffix || suffix.length !== 3) {
    alert("Please enter a valid 3-digit roll number (e.g. 007).");
    return;
  }

  activeSearchHT = PREFIX + suffix;
  renderSearchCard(activeSearchHT);
}

function renderSearchCard(fullHT) {
  const container = document.getElementById('searchResultContainer');
  const student = rawDataset.find(s => String(s.hallTicketNo).trim() === fullHT);
  container.classList.remove('hidden');

  if (!student) {
    container.innerHTML = `
      <div class="p-4 bg-[#f5efe6] border border-[#d6c8b4] rounded-xl text-[#4a3520] flex items-center justify-between max-w-lg mx-auto shadow-sm">
        <div class="flex items-center gap-3">
          <i data-lucide="alert-circle" class="w-5 h-5 text-[#8a5a24]"></i>
          <div>
            <p class="font-bold text-sm">Roll Number ${fullHT} Not Found</p>
            <p class="text-xs text-[#6b533b]">Please verify the roll number digits entered.</p>
          </div>
        </div>
        <button onclick="closeSearchCard()" class="text-[#6b533b] hover:text-[#2c221a] p-1"><i data-lucide="x" class="w-5 h-5 font-bold"></i></button>
      </div>`;
    lucide.createIcons();
    return;
  }

  const detained = isStudentDetained(student);
  const paid = isStudentPaid(student);
  const compactTime = formatShortTimestamp(student.timeStamp);

  if (detained) {
    container.innerHTML = `
      <div class="p-4 bg-[#faf3f1] border border-[#dfb8b0] rounded-xl text-[#6e2d20] space-y-2 relative max-w-lg mx-auto shadow-sm">
        <button onclick="closeSearchCard()" class="absolute top-3.5 right-3.5 text-[#8c3b2b] hover:text-[#4a1a11] p-1"><i data-lucide="x" class="w-5 h-5 font-bold"></i></button>
        <div class="flex items-center gap-2 font-bold text-[#8c3b2b] text-sm">
          <i data-lucide="shield-alert" class="w-5 h-5"></i>
          <span>Student Detained — Not Promoted (${student.hallTicketNo})</span>
        </div>
        <p class="text-xs text-[#7c3f2c]">Attendance is ${student.attendance}% (Below 30% cutoff threshold). Total Fee: ₹0</p>
      </div>`;
  } else if (paid) {
    container.innerHTML = `
      <div class="p-4 bg-[#faf6f0]/95 border border-[#d6c8b4] rounded-xl text-[#2c221a] space-y-2 relative max-w-lg mx-auto text-left shadow-sm">
        <button onclick="closeSearchCard()" class="absolute top-3.5 right-3.5 text-[#6b533b] hover:text-[#2c221a] p-1"><i data-lucide="x" class="w-5 h-5 font-bold"></i></button>
        <div class="flex items-center justify-between pr-8">
          <div class="flex items-center gap-2 font-bold text-[#2c221a] text-base">
            <span>${student.hallTicketNo}</span>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#edf3ec] text-[#355431] border border-[#bfd1bd]">Paid</span>
          </div>
        </div>
        <p class="text-xs text-[#6b533b]">Attendance: ${student.attendance}%</p>
        
        <div class="py-2 space-y-1 text-xs border-t border-b border-[#dfd3c1] my-2">
          <div class="flex justify-between py-0.5"><span class="text-[#6b533b]">Condonation :</span><span class="font-bold">₹${student.condonationFee || 0}</span></div>
          <div class="flex justify-between py-0.5"><span class="text-[#6b533b]">IXY Fee :</span><span class="font-bold">₹${student.ixyFee || 0}</span></div>
          <div class="flex justify-between py-0.5"><span class="text-[#6b533b]">Internship Fee :</span><span class="font-bold">₹${student.internship || 0}</span></div>
          <div class="flex justify-between py-0.5 text-[#2c221a] text-sm border-t border-[#dfd3c1] pt-1"><span class="font-bold">Total Paid :</span><span class="font-black">₹${student.total}</span></div>
          <div class="flex justify-between py-0.5 text-xs text-[#36596e]"><span class="font-semibold">Payment Mode :</span><span class="font-bold capitalize">${student.mode || '-'}</span></div>
        </div>

        <div class="text-xs text-[#7a634b]">Paid on: ${compactTime}</div>
      </div>`;
  } else {
    container.innerHTML = `
      <div class="p-4 bg-[#faf6f0]/95 border border-[#d6c8b4] rounded-xl space-y-3 text-left shadow-sm relative max-w-lg mx-auto">
        <button onclick="closeSearchCard()" class="absolute top-3.5 right-3.5 text-[#6b533b] hover:text-[#2c221a] p-1"><i data-lucide="x" class="w-5 h-5 font-bold"></i></button>
        
        <div class="flex justify-between items-start pr-8">
          <div>
            <h3 class="font-bold text-[#2c221a] text-base">${student.hallTicketNo}</h3>
            <p class="text-xs text-[#6b533b]">Attendance: ${student.attendance}% ${student.attendance < 75 ? '(Condonation Applied)' : ''}</p>
          </div>
          <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-[#efe7da] text-[#8a5a24] border border-[#dfd3c1]">Pending</span>
        </div>

        <div class="py-2 border-t border-b border-[#dfd3c1] space-y-1 text-xs">
          <div class="flex justify-between items-center py-0.5">
            <span class="text-[#6b533b] font-medium">Condonation :</span>
            <span class="font-bold text-[#2c221a]">₹${student.condonationFee || 0}</span>
          </div>
          <div class="flex justify-between items-center py-0.5">
            <span class="text-[#6b533b] font-medium">IXY Fee :</span>
            <span class="font-bold text-[#2c221a]">₹${student.ixyFee || 0}</span>
          </div>
          <div class="flex justify-between items-center py-0.5">
            <span class="text-[#6b533b] font-medium">Internship Fee :</span>
            <span class="font-bold text-[#2c221a]">₹${student.internship || 0}</span>
          </div>
          <div class="flex justify-between items-center py-1 pt-1.5 text-sm text-[#8a5a24] font-bold">
            <span>Total Due :</span>
            <span class="text-base font-black text-[#6b472a]">₹${student.total}</span>
          </div>
        </div>

        <div class="space-y-2.5 pt-0.5">
          <div class="w-full">
            <label class="block text-[11px] font-bold text-[#4a3520] mb-1">Re-type Bill Amount to Confirm (₹):</label>
            <input type="number" id="searchVerifyAmountInput" placeholder="Re-type ${student.total}"
                   class="w-full px-3.5 py-2 bg-[#fffdf9] border border-[#cbbba4] focus:border-[#6b472a] rounded-xl font-bold text-[#2c221a] focus:outline-none text-sm">
          </div>

          <div class="w-full">
            <label class="block text-[11px] font-bold text-[#4a3520] mb-1">Select Payment Mode:</label>
            <div class="flex items-center gap-4 bg-[#efe7da]/80 p-2.5 rounded-xl border border-[#dfd3c1]">
              <label class="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3b2918]">
                <input type="radio" name="searchPaymentMode" value="online" checked class="w-4 h-4 accent-[#6b472a]">
                <span>Online</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#3b2918]">
                <input type="radio" name="searchPaymentMode" value="cash" class="w-4 h-4 accent-[#6b472a]">
                <span>Cash</span>
              </label>
            </div>
          </div>

          <button onclick="submitSearchPayment('${student.hallTicketNo}', ${student.total})"
                  class="w-full px-5 py-2.5 wood-btn rounded-xl font-bold text-xs flex items-center justify-center gap-1.5">
            <i data-lucide="check" class="w-4 h-4"></i> Submit & Mark Paid
          </button>
        </div>
      </div>`;
  }

  lucide.createIcons();
}

function closeSearchCard() {
  activeSearchHT = null;
  const container = document.getElementById('searchResultContainer');
  container.classList.add('hidden');
  container.innerHTML = '';
  document.getElementById('rollSuffixInput').value = '';
}

function openPaymentModal(hallTicketNo) {
  const student = rawDataset.find(s => String(s.hallTicketNo).trim() === hallTicketNo);
  if (!student) return;

  activeModalStudent = student;
  document.getElementById('modalHallTicketDisplay').innerText = `Roll No: ${student.hallTicketNo}`;
  document.getElementById('modalBillAmountDisplay').innerText = `₹${student.total}`;
  document.getElementById('modalVerifyAmountInput').value = '';

  document.getElementById('paymentModal').classList.remove('hidden');
  lucide.createIcons();
}

function closePaymentModal() {
  document.getElementById('paymentModal').classList.add('hidden');
  activeModalStudent = null;
}

async function confirmModalPayment() {
  if (!activeModalStudent) return;
  const enteredAmount = parseFloat(document.getElementById('modalVerifyAmountInput').value) || 0;
  if (enteredAmount !== activeModalStudent.total) {
    alert(`Amount mismatch! Please re-type the exact total bill amount (₹${activeModalStudent.total}).`);
    return;
  }
  const selectedMode = document.querySelector('input[name="modalPaymentMode"]:checked')?.value || 'online';
  const htNo = activeModalStudent.hallTicketNo;
  const totalAmt = activeModalStudent.total;
  closePaymentModal();
  await executePayment(htNo, totalAmt, selectedMode);
}

async function submitSearchPayment(hallTicketNo, expectedTotal) {
  const enteredAmount = parseFloat(document.getElementById('searchVerifyAmountInput').value) || 0;
  if (enteredAmount !== expectedTotal) {
    alert(`Amount mismatch! Please re-type the exact total bill amount (₹${expectedTotal}).`);
    return;
  }
  const selectedMode = document.querySelector('input[name="searchPaymentMode"]:checked')?.value || 'online';
  await executePayment(hallTicketNo, expectedTotal, selectedMode);
}

async function executePayment(hallTicketNo, amount, paymentMode) {
  closeSearchCard();
  isWriting = true;
  updateSyncStatus('writing');

  // Optimistic instant local UI update
  rawDataset = rawDataset.map(item => {
    if (String(item.hallTicketNo).trim() !== hallTicketNo) return item;
    return {
      ...item,
      status: "paid",
      mode: paymentMode,
      timeStamp: new Date().toISOString()
    };
  });
  lastDataHash = JSON.stringify(rawDataset);
  renderTable();

  try {
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        hallTicketNo: hallTicketNo,
        paidAmount: amount,
        paymentMode: paymentMode
      })
    });
    const text = await res.text();
    let json = {};
    try { json = JSON.parse(text); } catch (e) {}

    if (json.status === "success" || res.ok) {
      updateSyncStatus('ok');
      await fetchSheetData(true);
    } else {
      updateSyncStatus('error');
      alert("Error updating sheet: " + (json.message || "Request failed"));
      await fetchSheetData(true);
    }
  } catch (err) {
    updateSyncStatus('ok');
    await fetchSheetData(true);
  } finally {
    isWriting = false;
  }
}

// --- Hybrid Bridge Download Engine ---
function triggerDownload(contentBytes, fileName, mimeType, dataUri) {
  if (window.AndroidBridge && typeof window.AndroidBridge.downloadFile === 'function') {
    try {
      window.AndroidBridge.downloadFile(dataUri, fileName, mimeType);
      return;
    } catch (e) {
      console.error("AndroidBridge error:", e);
    }
  }

  const isMobileApp = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  if (isMobileApp) {
    window.location.href = dataUri;
    return;
  }

  try {
    const blob = new Blob([contentBytes], { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  } catch (e) {
    window.location.href = dataUri;
  }
}

function exportToPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const filtered = getFilteredData();
  let totalSum = 0;
  let onlineSum = 0;
  let cashSum = 0;
  let condonationSum = 0;
  let ixySum = 0;
  let internshipSum = 0;

  const isPaidTab = currentTab === 'paid';

  const headers = isPaidTab
    ? [['S.No', 'Hall Ticket No', 'Attendance', 'Condonation Fee', 'IXY Fee', 'Internship', 'Total Fee', 'Status', 'Mode', 'Timestamp']]
    : [['S.No', 'Hall Ticket No', 'Attendance', 'Condonation Fee', 'IXY Fee', 'Internship', 'Total Fee']];

  const rows = filtered.map((item, idx) => {
    const itemTotal = Number(item.total) || 0;
    const condFee = Number(item.condonationFee) || 0;
    const ixyFee = Number(item.ixyFee) || 0;
    const internFee = Number(item.internship) || 0;

    totalSum += itemTotal;
    condonationSum += condFee;
    ixySum += ixyFee;
    internshipSum += internFee;

    const modeStr = (item.mode || "").toLowerCase().trim();
    if (modeStr === 'online') onlineSum += itemTotal;
    else if (modeStr === 'cash') cashSum += itemTotal;

    const baseRow = [
      String(idx + 1),
      String(item.hallTicketNo),
      String(item.attendance + '%'),
      String(condFee),
      String(ixyFee),
      String(internFee),
      String(itemTotal)
    ];
    if (isPaidTab) {
      baseRow.push(String(item.status));
      baseRow.push(String(item.mode || '-'));
      baseRow.push(formatShortTimestamp(item.timeStamp));
    }
    return baseRow;
  });

  if (isPaidTab) {
    rows.push([
      { content: 'SUBTOTALS', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: String(condonationSum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(ixySum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(internshipSum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(totalSum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: '', colSpan: 3 }
    ]);
    rows.push([
      { content: `ONLINE: INR ${onlineSum}   |   CASH: INR ${cashSum}   |   GRAND TOTAL: INR ${totalSum}`, colSpan: 10, styles: { halign: 'center', fontStyle: 'bold', fillColor: [245, 239, 230] } }
    ]);
  } else {
    rows.push([
      { content: 'SUBTOTALS', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: String(condonationSum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(ixySum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(internshipSum), styles: { fontStyle: 'bold', halign: 'right' } },
      { content: String(totalSum), styles: { fontStyle: 'bold', halign: 'right' } }
    ]);
    rows.push([
      { content: `TOTAL PENDING GRAND TOTAL: INR ${totalSum}`, colSpan: 7, styles: { halign: 'center', fontStyle: 'bold', fillColor: [245, 239, 230] } }
    ]);
  }

  doc.autoTable({
    startY: 22,
    head: headers,
    body: rows,
    theme: 'grid',
    pageBreak: 'auto',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: { font: 'times', fontSize: 12, cellPadding: 3, fontStyle: 'normal' },
    headStyles: { font: 'times', fontStyle: 'bold', fontSize: 12, fillColor: [92, 61, 36], textColor: 255, halign: 'center' },
    tableWidth: 'auto',
    margin: { left: 10, right: 10 },
    didDrawPage: function (data) {
      if (data.pageNumber === 1) {
        doc.setFont("times", "bold");
        doc.setFontSize(16);
        doc.text(`3A Student Fee Report - ${currentTab.toUpperCase()}`, doc.internal.pageSize.getWidth() / 2, 14, { align: 'center' });
      }
    }
  });

  const timeSuffix = getFormattedTimeSuffix();
  const fileName = `3A_Fee_Report_${currentTab}_${timeSuffix}.pdf`;
  const pdfBlob = doc.output('blob');
  const pdfDataUri = doc.output('datauristring');
  triggerDownload(pdfBlob, fileName, 'application/pdf', pdfDataUri);
}

function exportToExcel() {
  const filtered = getFilteredData();
  const isPaidTab = currentTab === 'paid';

  const sheetData = filtered.map((item, idx) => {
    const rowData = {
      "SNo": idx + 1,
      "HallTicketNo": item.hallTicketNo,
      "Attendance (%)": item.attendance,
      "Condonation Fee": item.condonationFee,
      "IXY Fee": item.ixyFee,
      "Internship": item.internship,
      "Total Fee": item.total
    };
    if (isPaidTab) {
      rowData["Status"] = item.status;
      rowData["Mode"] = item.mode || '-';
      rowData["Time Stamp"] = formatShortTimestamp(item.timeStamp);
    }
    return rowData;
  });

  const worksheet = XLSX.utils.json_to_sheet(sheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, currentTab.toUpperCase());

  const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const excelBlob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

  const wboutBase64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  const excelDataUri = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + wboutBase64;

  const timeSuffix = getFormattedTimeSuffix();
  const fileName = `3A_Fee_Report_${currentTab}_${timeSuffix}.xlsx`;

  triggerDownload(excelBlob, fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', excelDataUri);
}
