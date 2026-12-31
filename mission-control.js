(() => {
  const CLIENT_ID = "4ee3e5d2-4598-4656-8e20-358dc63226da";
  const TENANT_ID = "04bfc180-5650-4f0b-9a97-22fc45c33b9c";
  const WORKBOOK_ITEM_ID = "015GYJNAHEDZFFW2NWT5CZ6D5HMWSBNW7W";
  const SCOPES = ["User.Read", "Files.ReadWrite"];
  const MAIL_SCOPE = "Mail.Send";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const money = value => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value || 0);
  const number = value => Number(String(value ?? "").replace(/[$,%]/g,"").replace(/,/g,"")) || 0;
  const toCertainty = value => { const n = number(value); return n <= 1 ? Math.round(n * 100) : Math.round(n); };
  const displayDate = value => {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    let date;
    if (Number.isFinite(Number(raw)) && Number(raw) > 1000 && Number(raw) < 100000) date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(raw)) * 86400000);
    else {
      const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
      date = iso ? new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))) : new Date(raw);
    }
    return Number.isNaN(date.getTime()) ? raw : new Intl.DateTimeFormat("en-US",{month:"short",day:"2-digit",year:"numeric",timeZone:"UTC"}).format(date);
  };
  let records = [];
  let deposits = [];
  let processing = [];
  let processingColumnCount = 0;
  let processingHeaders = [];
  let graphClient;

  function receiptUrl(formula, value) {
    const match = String(formula || "").match(/HYPERLINK\(\s*"([^"]+)"/i);
    const candidate = match ? match[1].replace(/""/g, '"') : String(value || "").trim();
    return /^https?:\/\//i.test(candidate) ? candidate : "";
  }

  function parse(values, formulas) {
    const [headers, ...rows] = values || [];
    if (!headers) throw new Error("The CMSLedger workbook is empty.");
    const index = label => headers.findIndex(header => String(header ?? "").trim().toLowerCase() === label.toLowerCase());
    const columns = { vendor:index("Vendor"), category:index("Category"), client:index("Client"), amount:index("Amount"), certainty:index("AI Certainty (%)"), receipt:index("Receipt"), date:index("Date"), reviewStatus:index("Review Status") };
    if ([columns.vendor,columns.category,columns.client,columns.amount,columns.certainty].some(value => value < 0)) throw new Error("The workbook does not have the CMSLedger columns Mission Control expects.");
    return rows.map((row, rowIndex) => ({
      id:rowIndex, sheetRow:rowIndex + 2, hasAmount:String(row[columns.amount] ?? "").trim(), vendor:String(row[columns.vendor] ?? "Unclassified vendor").trim(), category:String(row[columns.category] ?? "Unclassified").trim(),
      client:String(row[columns.client] ?? "CMS Tech").trim(), amount:number(row[columns.amount]), certainty:toCertainty(row[columns.certainty]), receiptUrl:receiptUrl(formulas?.[rowIndex + 1]?.[columns.receipt], row[columns.receipt]), date:displayDate(row[columns.date]), reviewStatus:columns.reviewStatus < 0 ? "" : String(row[columns.reviewStatus] ?? "").trim()
    })).filter(record => record.hasAmount);
  }

  function parseDeposits(values) {
    const [headers, ...rows] = values || [];
    if (!headers) return [];
    const index = label => headers.findIndex(header => String(header ?? "").trim().toLowerCase() === label.toLowerCase());
    const date = index("Date Deposited"), amount = index("Deposit Amount"), source = index("Source"), client = index("Client/Project Name");
    if (amount < 0) return [];
    return rows.filter(row => String(row[amount] ?? "").trim()).map((row, id) => ({ id, date:displayDate(row[date]), amount:number(row[amount]), source:String(row[source] ?? "").trim(), client:String(row[client] ?? "").trim() }));
  }

  function parseProcessing(values) {
    const [headers, ...rows] = values || [];
    if (!headers) return [];
    const index = label => headers.findIndex(header => String(header ?? "").trim().toLowerCase() === label.toLowerCase());
    const status = index("Status"), vendor = index("Vendor"), total = index("Total"), notes = index("Notes / Error"), date = index("Transaction Date");
    if (status < 0) return [];
    return rows.filter(row => String(row[status] ?? "").trim()).map((row, id) => ({ id, sheetRow:id + 2, status:String(row[status] ?? "").trim(), vendor:String(row[vendor] ?? "Unidentified receipt").trim(), total:number(row[total]), notes:String(row[notes] ?? "").trim(), date:displayDate(row[date]) }));
  }

  async function fetchProcessing(account) {
    try {
      const data = await graphRequest(account, "worksheets/Processing Log/usedRange");
      processingColumnCount = data.columnCount || data.values?.[0]?.length || 1;
      processingHeaders = data.values?.[0] || [];
      return parseProcessing(data.values);
    } catch (error) { if (String(error.message).includes("404")) return []; throw error; }
  }

  function isNeedsReview(item) { return /needs review/i.test(item.status || ""); }
  function isDuplicate(item) { return /duplicate/i.test(item.status || ""); }
  function matchingRecord(item) {
    const vendor = String(item.vendor || "").trim().toLowerCase();
    return records.find(record => !record.reviewStatus && record.certainty < 95 && String(record.vendor || "").trim().toLowerCase() === vendor) || null;
  }
  function renderCaptureHealth() {
    const panel = $("captureHealth");
    if (!panel) return;
    const needsReview = processing.filter(isNeedsReview);
    const duplicates = processing.filter(isDuplicate);
    const receiptFlags = records.filter(record => record.certainty < 95 && !record.reviewStatus && !needsReview.some(item => matchingRecord(item)?.id === record.id));
    const reviewRows = needsReview.map(item => {
      const detail = item.notes || (item.date ? "Transaction date: " + item.date : "No processing note");
      return '<div class="empty-row exception-row"><span><b style="color:#ffb36b">Needs review</b> · ' + esc(item.vendor) + '<br><small style="color:#bca899">' + esc(detail) + '</small></span><button class="review-flag" type="button" data-processing-review-id="' + item.id + '">Review</button></div>';
    });
    const receiptRows = receiptFlags.map(record => '<div class="empty-row exception-row"><span><b style="color:#ffb36b">Needs review</b> · ' + esc(record.vendor) + '<br><small style="color:#bca899">AI extraction confidence: ' + record.certainty + '%</small></span><button class="review-flag" type="button" data-expense-id="' + record.id + '">Review</button></div>');
    const duplicateRows = duplicates.map(item => '<div class="empty-row exception-row"><span><b style="color:#ffc247">Duplicate</b> · ' + esc(item.vendor) + '<br><small style="color:#bca899">' + esc(item.notes || "Duplicate intake record blocked before ledger entry.") + '</small></span><button class="review-flag delete-duplicate" type="button" data-processing-id="' + item.id + '">Delete duplicate</button></div>');
    const attention = reviewRows.concat(receiptRows, duplicateRows);
    $("captureSummary").textContent = attention.length ? attention.length + " item" + (attention.length === 1 ? "" : "s") + " require attention" : "No review items or duplicates";
    panel.innerHTML = attention.length ? attention.join("") : '<div class="empty-row">No receipt review items or duplicates.</div>';
    const breakdown = $("intakeBreakdown");
    if (breakdown) breakdown.innerHTML = processing.length ? processing.map(item => {
      const tone = isNeedsReview(item) ? "#ffb36b" : isDuplicate(item) ? "#ffc247" : /failed|error/i.test(item.status) ? "#ff9b6b" : "#78e8a2";
      const detail = item.notes || (item.date ? "Transaction date: " + item.date : "No processing note");
      return '<div class="empty-row"><span><b style="color:' + tone + '">' + esc(item.status) + '</b> · ' + esc(item.vendor) + '<br><small style="color:#bca899">' + esc(detail) + '</small></span><strong style="color:#efe1d5">' + (item.total ? money(item.total) : "—") + '</strong></div>';
    }).join("") : '<div class="empty-row">No processing-log activity found.</div>';
    $("intakeCount").textContent = processing.length + " processing event" + (processing.length === 1 ? "" : "s") + " · " + needsReview.length + " needs review · " + duplicates.length + " duplicate" + (duplicates.length === 1 ? "" : "s");
  }
  async function fetchDeposits(account) {
    try {
      const data = await graphRequest(account, "worksheets/Deposits/usedRange");
      return parseDeposits(data.values);
    } catch (error) {
      if (String(error.message).includes("404")) return [];
      throw error;
    }
  }

  function renderCashFlow() {
    const totalExpenses = records.reduce((sum, record) => sum + record.amount, 0);
    const totalDeposits = deposits.reduce((sum, deposit) => sum + deposit.amount, 0);
    const max = Math.max(1, totalExpenses, totalDeposits);
    const net = totalDeposits - totalExpenses;
    $("cashNet").textContent = (net >= 0 ? "+" : "−") + money(Math.abs(net));
    $("cashNet").style.color = net >= 0 ? "#78e8a2" : "#ff9b6b";
    $("cashFlowChart").innerHTML = '<div class="cash-column"><div class="cash-amount"><span>Deposits</span><b style="color:#78e8a2">' + money(totalDeposits) + '</b></div><div class="cash-pillar"><span class="deposit-fill" style="height:' + Math.max(4, totalDeposits / max * 100) + '%"></span></div></div><div class="cash-column"><div class="cash-amount"><span>Expenses</span><b style="color:#ffc247">' + money(totalExpenses) + '</b></div><div class="cash-pillar"><span class="expense-fill" style="height:' + Math.max(4, totalExpenses / max * 100) + '%"></span></div></div>';
    $("cashFlowNote").textContent = (deposits.length ? deposits.length + " deposit" + (deposits.length === 1 ? "" : "s") + " reconciled" : "No deposits recorded yet") + " · private workbook totals";
  }

  function render() {
    const query = $("expenseSearch").value.trim().toLowerCase();
    const client = $("clientFilter").value;
    const matching = records.filter(record => (!client || record.client === client) && (!query || [record.vendor,record.category,record.client,record.date].join(" ").toLowerCase().includes(query)));
    const hasFilter = Boolean(client || query);
    const recent = [...matching].sort((a,b) => {
      const aTime=Date.parse(a.date), bTime=Date.parse(b.date);
      return (Number.isFinite(bTime)?bTime:-Infinity) - (Number.isFinite(aTime)?aTime:-Infinity);
    }).slice(0,5);
    const visible = hasFilter ? matching : recent;
    const total = matching.reduce((sum, record) => sum + record.amount, 0);
    const average = matching.length ? Math.round(matching.reduce((sum,record) => sum + record.certainty,0) / matching.length) : 0;
    $("visibleSpend").textContent = money(total);
    $("deductible").textContent = money(total);
    $("receiptCertainty").textContent = visible.length ? average + "%" : "—";
    $("needsReview").textContent = visible.filter(record => record.certainty < 95).length;
    $("visibleNote").textContent = hasFilter ? matching.length + " matching ledger record" + (matching.length === 1 ? "" : "s") : "Latest " + visible.length + " of " + matching.length + " ledger records";

    $("ledgerRows").innerHTML = visible.length ? visible.map(record => '<div class="empty-row" data-expense-id="' + record.id + '"><span><b style="color:#efe1d5">' + esc(record.vendor) + '</b> · ' + esc(record.category) + '<br><small style="color:#38dfd0">' + esc(record.date || "Date not recorded") + ' · ' + esc(record.client) + '</small></span><strong style="color:#ffc247">' + money(record.amount) + '</strong></div>').join("") : '<div class="empty-row">No matching ledger records.</div>';

    const groups = visible.reduce((all,record) => { all[record.category] = (all[record.category] || 0) + record.amount; return all; }, {});
    const peakCategory = Math.max(1,...Object.values(groups));
    const categoryPanel = $("categories");
    if (categoryPanel) categoryPanel.innerHTML = Object.keys(groups).length ? Object.entries(groups).map(([category, amount]) => '<div class="category"><span>' + esc(category) + '</span><div class="bar"><span style="width:' + (amount / peakCategory * 100) + '%"></span></div><b>' + money(amount) + '</b></div>').join("") : '<div class="category"><span>No category data</span><div class="bar"><span></span></div><b>—</b></div>';

    const curveRecords = [...visible].sort((a,b) => Date.parse(a.date) - Date.parse(b.date));
    const values = []; curveRecords.reduce((sum,record) => { sum += record.amount; values.push(sum); return sum; },0);
    const peak = Math.max(1,...values);
    $("curveContext").textContent = visible.length ? "Cumulative spend across the " + visible.length + " displayed transaction" + (visible.length === 1 ? "." : "s.") + " Click a transaction below to open its full record." : "No transactions match the current view.";
    $("curveStart").textContent = curveRecords[0]?.date || "Earlier";
    $("curveEnd").textContent = curveRecords[curveRecords.length - 1]?.date || "Most recent";
    const curve = $("curve");
    curve.innerHTML = values.map((value,index) => {
      const x = 20 + 960 * (values.length === 1 ? .5 : index / (values.length - 1));
      const y = 230 - 200 * value / peak;
      return {x,y};
    }).map(point => '<circle cx="' + point.x + '" cy="' + point.y + '" r="8" fill="#ffc247" stroke="#7a3b07" stroke-width="5"></circle>').join("");
    const points = values.map((value,index) => (20 + 960 * (values.length === 1 ? .5 : index / (values.length - 1))) + "," + (230 - 200 * value / peak)).join(" ");
    curve.insertAdjacentHTML("afterbegin", points ? '<polyline points="' + points + '" fill="none" stroke="#ffc247" stroke-width="4"></polyline>' : "");
    renderCashFlow();
    renderCaptureHealth();
  }

  async function graphRequest(account, path, options = {}) {
    const token = await graphClient.acquireTokenSilent({account,scopes:SCOPES});
    const headers = {Authorization:"Bearer " + token.accessToken, ...(options.headers || {})};
    const response = await fetch("https://graph.microsoft.com/v1.0/me/drive/items/" + WORKBOOK_ITEM_ID + "/workbook/" + path, {...options, headers});
    if (!response.ok) throw new Error("Microsoft Graph returned " + response.status);
    return response.status === 204 ? null : response.json();
  }

  async function ensureDepositsSheet(account) {
    try { await graphRequest(account, "worksheets/Deposits/usedRange"); return; }
    catch (error) {
      if (!String(error.message).includes("404")) throw error;
    }
    await graphRequest(account, "worksheets/add", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"Deposits"})});
    await graphRequest(account, "worksheets/Deposits/range(address='A1:D1')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[["Date Deposited","Deposit Amount","Source","Client/Project Name"]]})});
  }

  function openDeposit() {
    $("depositForm").reset();
    $("depositDate").value = new Date().toISOString().slice(0,10);
    $("depositStatus").textContent = "";
    $("depositStatus").className = "deposit-status";
    $("depositModal").hidden = false;
    $("depositModal").setAttribute("aria-hidden","false");
    $("depositAmount").focus();
  }

  function closeDeposit() { $("depositModal").hidden = true; $("depositModal").setAttribute("aria-hidden","true"); }
  function showDepositHistory() {
    const panel = $("depositHistory");
    panel.hidden = false;
    panel.innerHTML = deposits.length ? '<div class="deposit-history-title">Deposit history</div>' + deposits.map(deposit => '<div class="deposit-history-row"><span>' + esc(deposit.date || "No date") + '<small>' + esc(deposit.source || "Source not recorded") + (deposit.client ? ' · ' + esc(deposit.client) : "") + '</small></span><b>' + money(deposit.amount) + '</b></div>').join("") : '<div class="deposit-history-empty">No deposits recorded yet.</div>';
  }

  async function saveDeposit(event) {
    event.preventDefault();
    const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
    if (!account) return signIn();
    const date = $("depositDate").value;
    const amount = Number($("depositAmount").value);
    const source = $("depositSource").value.trim();
    const client = $("depositClient").value.trim();
    if (!date || !(amount > 0) || !source) return;
    const submit = $("depositSubmit"), status = $("depositStatus");
    submit.disabled = true; submit.textContent = "Saving private deposit…"; status.textContent = "";
    try {
      await ensureDepositsSheet(account);
      const range = await graphRequest(account, "worksheets/Deposits/usedRange");
      const row = (range.rowIndex || 0) + (range.rowCount || 1) + 1;
      await graphRequest(account, "worksheets/Deposits/range(address='A" + row + ":D" + row + "')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[[date,amount,source,client]]})});
      deposits.push({date, amount, source, client});
      renderCashFlow();
      showDepositHistory();
      status.textContent = "Deposit saved to the private workbook.";
      submit.textContent = "Saved";
      setTimeout(closeDeposit, 800);
    } catch (error) {
      console.error(error); status.className = "deposit-status error"; status.textContent = "Could not save the deposit. Please try again."; submit.textContent = "Save private deposit";
    } finally { submit.disabled = false; }
  }

  function showError(error) {
    console.error(error);
    $("visibleNote").textContent = "Microsoft connection needs attention";
    $("signInButton").disabled = false;
    $("signInButton").textContent = "Reconnect Microsoft 365";
    $("signInButton").onclick = signIn;
  }

  async function fetchLedger(account) {
    const token = await graphClient.acquireTokenSilent({account,scopes:SCOPES});
    const response = await fetch("https://graph.microsoft.com/v1.0/me/drive/items/" + WORKBOOK_ITEM_ID + "/workbook/worksheets/Expenses/usedRange", {headers:{Authorization:"Bearer " + token.accessToken}});
    if (!response.ok) throw new Error("Microsoft Graph returned " + response.status);
    const data = await response.json();
    records = parse(data.values, data.formulas);
    deposits = await fetchDeposits(account);
    processing = await fetchProcessing(account);
    const clients = [...new Set(records.map(record => record.client).filter(Boolean))].sort();
    $("clientFilter").innerHTML = '<option value="">All clients</option>' + clients.map(client => '<option value="' + esc(client) + '">' + esc(client) + '</option>').join("");
    ["clientFilter","expenseSearch","resetButton","depositButton","intakeButton"].forEach(id => $(id).disabled = false);
    document.querySelector(".chart").classList.add("connected");
    $("signInButton").disabled = false;
    $("signInButton").textContent = "Refresh private ledger";
    $("signInButton").onclick = refreshLedger;
    render();
  }

  async function refreshLedger() {
    const button = $("signInButton");
    button.disabled = true;
    button.textContent = "Refreshing private ledger…";
    $("visibleNote").textContent = "Checking Microsoft 365 for updated expenses…";
    try {
      const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
      if (!account) {
        await graphClient.loginRedirect({scopes:SCOPES});
        return;
      }
      graphClient.setActiveAccount(account);
      await fetchLedger(account);
    } catch (error) {
      if (error instanceof msal.InteractionRequiredAuthError ||
          /interaction_required|consent_required|login_required/i.test(String(error?.errorCode || ""))) {
        $("visibleNote").textContent = "Microsoft requires a fresh sign-in.";
        try {
          await graphClient.acquireTokenRedirect({scopes:SCOPES,account:graphClient.getActiveAccount() || graphClient.getAllAccounts()[0]});
          return;
        } catch (redirectError) {
          showError(redirectError);
        }
      } else {
        showError(error);
      }
    } finally {
      button.disabled = false;
      if (button.textContent === "Refreshing private ledger…") button.textContent = "Refresh private ledger";
    }
  }

  function excelColumn(number) {
    let result = "";
    while (number > 0) { const remainder = (number - 1) % 26; result = String.fromCharCode(65 + remainder) + result; number = Math.floor((number - 1) / 26); }
    return result;
  }

  async function ensureReviewColumn(account) {
    const range = await graphRequest(account, "worksheets/Expenses/usedRange");
    const headers = range.values?.[0] || [];
    const existing = headers.findIndex(value => String(value ?? "").trim().toLowerCase() === "review status");
    if (existing >= 0) return existing + 1;
    const column = excelColumn((range.columnIndex || 0) + (range.columnCount || headers.length) + 1);
    await graphRequest(account, "worksheets/Expenses/range(address='" + column + "1')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[["Review Status"]]})});
    return (range.columnIndex || 0) + (range.columnCount || headers.length) + 1;
  }

  async function sendReturnMessage(account, record, recipient) {
    let token;
    try { token = await graphClient.acquireTokenSilent({account,scopes:[...SCOPES, MAIL_SCOPE]}); }
    catch (error) { token = await graphClient.acquireTokenPopup({account,scopes:[...SCOPES, MAIL_SCOPE]}); }
    const subject = "CMS Tech receipt needs correction — " + record.vendor;
    const content = "Hello,\n\nThe receipt submitted for " + record.vendor + " (" + money(record.amount) + (record.date ? ", dated " + record.date : "") + ") needs correction or clarification before it can be entered into CMSLedger. Please review and resend the corrected receipt.\n\nThank you,\nCMS Tech";
    const response = await fetch("https://graph.microsoft.com/v1.0/me/sendMail",{method:"POST",headers:{Authorization:"Bearer " + token.accessToken,"Content-Type":"application/json"},body:JSON.stringify({message:{subject,body:{contentType:"Text",content},toRecipients:[{emailAddress:{address:recipient}}]},saveToSentItems:true})});
    if (!response.ok) throw new Error("Microsoft Graph returned " + response.status);
  }

  async function decideReview(status) {
    const id = Number($("expenseModal").dataset.expenseId);
    const record = records.find(item => item.id === id);
    const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
    if (!record || !account) return;
    const state = $("reviewState");
    const rejecting = status.startsWith("Rejected");
    const recipient = $("returnEmail").value.trim();
    if (rejecting && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      state.textContent = "Enter the sender's email address to send the return notice.";
      $("returnEmail").focus();
      return;
    }
    $("reviewApprove").disabled = true; $("reviewDeny").disabled = true;
    state.textContent = rejecting ? "Sending return notice…" : "Approving and entering receipt…";
    try {
      if (rejecting) await sendReturnMessage(account, record, recipient);
      const column = await ensureReviewColumn(account);
      await graphRequest(account, "worksheets/Expenses/range(address='" + excelColumn(column) + record.sheetRow + "')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[[status]]})});
      record.reviewStatus = status;
      state.textContent = rejecting ? "Return notice sent and receipt marked rejected." : "Receipt approved and entered.";
      $("reviewActions").hidden = true;
      $("returnEmail").hidden = true;
      render();
    } catch (error) {
      console.error(error); state.textContent = rejecting ? "Could not send the return notice; the receipt was not changed." : "Could not save the review. Please try again.";
    } finally { $("reviewApprove").disabled = false; $("reviewDeny").disabled = false; }
  }

  async function deleteDuplicate(processingId) {
    const item = processing.find(entry => entry.id === Number(processingId));
    const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
    if (!item || !account || !isDuplicate(item)) return;
    if (!window.confirm("Delete this duplicate Processing Log entry? The original expense record will not be changed.")) return;
    const button = document.querySelector('[data-processing-id="' + item.id + '"]');
    if (button) { button.disabled = true; button.textContent = "Deleting…"; }
    try {
      const endColumn = excelColumn(processingColumnCount || 1);
      await graphRequest(account, "worksheets/Processing Log/range(address='A" + item.sheetRow + ":" + endColumn + item.sheetRow + "')/delete", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({shift:"Up"})});
      processing = processing.filter(entry => entry.id !== item.id);
      processing.forEach(entry => { if (entry.sheetRow > item.sheetRow) entry.sheetRow -= 1; });
      renderCaptureHealth();
    } catch (error) {
      console.error(error);
      if (button) { button.disabled = false; button.textContent = "Could not delete"; }
    }
  }

  async function setProcessingStatus(account, item, status) {
    const statusIndex = processingHeaders.findIndex(header => String(header ?? "").trim().toLowerCase() === "status");
    if (statusIndex < 0) throw new Error("Processing Log does not have a Status column.");
    await graphRequest(account, "worksheets/Processing Log/range(address='" + excelColumn(statusIndex + 1) + item.sheetRow + "')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[[status]]})});
    item.status = status;
  }

  async function decideProcessingReview(status) {
    const id = Number($("expenseModal").dataset.processingReviewId);
    const item = processing.find(entry => entry.id === id);
    const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
    if (!item || !account) return;
    const state = $("reviewState");
    const rejecting = status.startsWith("Rejected");
    const recipient = $("returnEmail").value.trim();
    if (rejecting && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      state.textContent = "Enter the sender's email address to send the return notice.";
      $("returnEmail").focus();
      return;
    }
    $("reviewApprove").disabled = true; $("reviewDeny").disabled = true;
    state.textContent = rejecting ? "Sending return notice…" : "Entering approved receipt…";
    try {
      if (rejecting) {
        await sendReturnMessage(account, {vendor:item.vendor,amount:item.total,date:item.date}, recipient);
        await setProcessingStatus(account, item, "Rejected — return to sender");
        state.textContent = "Return notice sent and intake item rejected.";
      } else {
        await ensureReviewColumn(account);
        const range = await graphRequest(account, "worksheets/Expenses/usedRange");
        const headers = range.values?.[0] || [];
        const row = (range.rowIndex || 0) + (range.rowCount || 1) + 1;
        const values = headers.map(header => {
          const key=String(header ?? "").trim().toLowerCase();
          if (key === "date") return item.date;
          if (key === "vendor") return item.vendor;
          if (key === "amount") return item.total;
          if (key === "tax") return "";
          if (key === "category") return "Unclassified";
          if (key === "client") return "CMS Tech";
          if (key === "payment") return "Unspecified";
          if (key === "ai certainty (%)") return 0;
          if (key === "notes") return item.notes || "Approved from Processing Log";
          if (key === "review status") return "Approved";
          return "";
        });
        const lastColumn = excelColumn((range.columnIndex || 0) + headers.length);
        await graphRequest(account, "worksheets/Expenses/range(address='A" + row + ":" + lastColumn + row + "')", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({values:[values]})});
        await setProcessingStatus(account, item, "Approved & entered");
        state.textContent = "Receipt approved and entered into the live ledger.";
      }
      $("reviewActions").hidden = true;
      $("returnEmail").hidden = true;
      renderCaptureHealth();
    } catch (error) {
      console.error(error); state.textContent = "Could not complete this intake review. Nothing was changed.";
    } finally { $("reviewApprove").disabled = false; $("reviewDeny").disabled = false; }
  }

  function openProcessingReview(id) {
    const item = processing.find(entry => entry.id === Number(id)); if (!item) return;
    $("expenseTitle").textContent = item.vendor;
    $("expenseFacts").innerHTML = [["Amount",money(item.total)],["Date",item.date || "Not recorded"],["Status",item.status],["Source","Processing Log"]].map(([label,value]) => '<div class="expense-fact"><label>' + esc(label) + '</label><b>' + esc(value) + '</b></div>').join("");
    const receipt = $("viewReceipt"); receipt.href="#"; receipt.setAttribute("aria-disabled","true"); receipt.textContent="Receipt link unavailable";
    $("expenseModal").dataset.processingReviewId=item.id;
    delete $("expenseModal").dataset.expenseId;
    $("reviewActions").hidden=false;
    $("returnEmail").hidden=false; $("returnEmail").value="";
    $("reviewApprove").textContent="Approve & enter";
    $("reviewState").textContent="Approve creates a live expense entry; default fields are Unclassified, CMS Tech, and Unspecified; they remain visible for later correction in the workbook.";
    $("expenseModal").hidden=false; $("expenseModal").setAttribute("aria-hidden","false");
  }

  function closeExpense() { $("expenseModal").hidden = true; $("expenseModal").setAttribute("aria-hidden","true"); }
  function openIntake() { $("intakeModal").hidden = false; $("intakeModal").setAttribute("aria-hidden","false"); }
  function closeIntake() { $("intakeModal").hidden = true; $("intakeModal").setAttribute("aria-hidden","true"); }
  function openExpense(id) {
    const record = records.find(item => item.id === Number(id)); if (!record) return;
    $("expenseTitle").textContent = record.vendor;
    $("expenseFacts").innerHTML = [["Amount",money(record.amount)],["Category",record.category],["Client",record.client],["Date",record.date || "Not recorded"],["AI certainty",record.certainty + "%"]].map(([label,value]) => '<div class="expense-fact"><label>' + esc(label) + '</label><b>' + esc(value) + '</b></div>').join("");
    const receipt = $("viewReceipt"); receipt.href = record.receiptUrl || "#"; receipt.setAttribute("aria-disabled", record.receiptUrl ? "false" : "true"); receipt.textContent = record.receiptUrl ? "View receipt ↗" : "No receipt linked";
    $("expenseModal").dataset.expenseId = record.id;
    delete $("expenseModal").dataset.processingReviewId;
    $("reviewApprove").textContent = "Approve receipt";
    const needsDecision = record.certainty < 95 && !record.reviewStatus;
    $("reviewActions").hidden = !needsDecision;
    $("returnEmail").hidden = !needsDecision;
    $("returnEmail").value = "";
    $("reviewState").textContent = record.reviewStatus ? "Review status: " + record.reviewStatus : (needsDecision ? "This receipt is flagged for review." : "No review action required.");
    $("expenseModal").hidden = false; $("expenseModal").setAttribute("aria-hidden","false");
  }

  async function signIn() {
    $("signInButton").disabled = true;
    $("signInButton").textContent = "Opening Microsoft sign-in…";
    await graphClient.loginRedirect({scopes:SCOPES});
  }

  async function start() {
    const style = document.createElement("style");
    style.textContent = ".chart.connected:after{display:none}";
    document.head.appendChild(style);
    graphClient = new msal.PublicClientApplication({
      auth:{clientId:CLIENT_ID,authority:"https://login.microsoftonline.com/" + TENANT_ID,redirectUri:"https://cmstech.ai/mission-control.html"},
      cache:{cacheLocation:"sessionStorage"}
    });
    await graphClient.initialize();
    await graphClient.handleRedirectPromise();
    $("signInButton").onclick = signIn;
    $("expenseSearch").addEventListener("input", render);
    $("clientFilter").addEventListener("change", render);
    $("resetButton").addEventListener("click", () => { $("clientFilter").value = ""; $("expenseSearch").value = ""; render(); });
    $("depositButton").addEventListener("click", openDeposit);
    $("intakeButton").addEventListener("click", openIntake);
    $("intakeClose").addEventListener("click", closeIntake);
    $("intakeModal").addEventListener("click", event => { if (event.target === $("intakeModal")) closeIntake(); });
    $("captureHealth").addEventListener("click", event => {
      const duplicate = event.target.closest("[data-processing-id]");
      if (duplicate) { deleteDuplicate(duplicate.dataset.processingId); return; }
      const review = event.target.closest("[data-processing-review-id]");
      if (review) { openProcessingReview(review.dataset.processingReviewId); return; }
      const button = event.target.closest("[data-expense-id]");
      if (button) openExpense(button.dataset.expenseId);
    });
    $("depositForm").addEventListener("submit", saveDeposit);
    $("depositClose").addEventListener("click", closeDeposit);
    $("depositHistoryButton").addEventListener("click", showDepositHistory);
    $("depositModal").addEventListener("click", event => { if (event.target === $("depositModal")) closeDeposit(); });
    $("ledgerRows").addEventListener("click", event => { const row = event.target.closest("[data-expense-id]"); if (row) openExpense(row.dataset.expenseId); });
    $("expenseClose").addEventListener("click", closeExpense);
    $("reviewApprove").addEventListener("click", () => $("expenseModal").dataset.processingReviewId !== undefined ? decideProcessingReview("Approved & entered") : decideReview("Approved"));
    $("reviewDeny").addEventListener("click", () => $("expenseModal").dataset.processingReviewId !== undefined ? decideProcessingReview("Rejected — return to sender") : decideReview("Rejected — return to sender"));
    $("expenseModal").addEventListener("click", event => { if (event.target === $("expenseModal")) closeExpense(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") { closeExpense(); closeDeposit(); closeIntake(); } });
    const account = graphClient.getActiveAccount() || graphClient.getAllAccounts()[0];
    if (account) {
      graphClient.setActiveAccount(account);
      $("signInButton").textContent = "Loading private ledger…";
      try { await fetchLedger(account); } catch (error) { showError(error); }
    }
  }
  start().catch(showError);
})();
