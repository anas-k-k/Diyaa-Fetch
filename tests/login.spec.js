require("dotenv").config();
const { test, expect } = require("@playwright/test");
const { LoginPage } = require("./pages/loginPage");
const { OrderListPage } = require("./pages/orderListPage");
const fs = require("fs");
const path = require("path");

test("navigate to diyaa.in/login and type credentials using page object", async ({
  page,
}) => {
  test.setTimeout(0);
  const login = new LoginPage(page);
  await login.goto();
  await expect(page).toHaveURL(/.*\/login/);

  const username = process.env.LOGIN_USERNAME;
  const password = process.env.LOGIN_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Missing LOGIN_USERNAME and/or LOGIN_PASSWORD in environment. Add them to a .env file or set env vars."
    );
  }

  await login.fillUsername(username, { delay: 120 });
  await login.fillPassword(password, { delay: 120 });
  await login.submit();
  // wait for master page to load after successful login
  await page.waitForURL(/.*\/master/, { timeout: 0 });

  // open Orders -> Order List from the left sidebar and verify navigation
  await login.selectOrderList();
  await page.waitForURL(/.*\/inventory\/order_list/, { timeout: 0 });
  await expect(page).toHaveURL(/.*\/inventory\/order_list/);
  // basic visibility check for the Order List page - check the page header
  await expect(page.locator('h3.box-title:has-text("Order List")')).toBeVisible(
    { timeout: 5000 }
  );

  // create OrderListPage and fetch synced orders
  const orders = new OrderListPage(page);

  // Use the new method to select 'synced' status, 'All' from show dropdown,
  // click Fetch button and extract table rows
  const extractedRows = await orders.fetchSyncedOrders();

  // Log the extracted data for verification
  console.log(`Extracted ${extractedRows.length} rows from synced orders`);
  extractedRows.forEach((row, index) => {
    console.log(
      `Row ${row.rowIndex}:`,
      row.data.map((cell) => cell.content).join(" | ")
    );
  });

  // Initialize tracking variables for summary
  const processingResults = {
    totalRows: extractedRows.length,
    successful: [],
    errors: [],
  };

  // Process each row and call completeShiprocketForOrder with the order ID
  for (const row of extractedRows) {
    if (row.data && row.data.length > 0) {
      // Extract order ID from the first cell content
      // The first cell contains button text with the order ID
      const firstCellContent = row.data[0].content;

      // Extract the order ID (numeric value) from the cell content
      // Looking for the pattern like "86190Copy" and extracting just the number
      const orderIdMatch = firstCellContent.match(/(\d+)/);

      if (orderIdMatch) {
        const orderId = orderIdMatch[1];
        console.log(`Processing order ID: ${orderId} (Row ${row.rowIndex})`);

        try {
          const result = await orders.completeShiprocketForOrder(orderId);
          console.log(`Order ${orderId} processing result:`, result);

          if (result.fetched) {
            processingResults.successful.push(orderId);
          } else {
            processingResults.errors.push({
              orderId: orderId,
              reason: result.reason || "Unknown error",
            });
          }
        } catch (error) {
          console.error(`Error processing order ${orderId}:`, error.message);
          processingResults.errors.push({
            orderId: orderId,
            reason: error.message,
          });
        }
      } else {
        console.log(
          `Could not extract order ID from row ${row.rowIndex}: "${firstCellContent}"`
        );
        processingResults.errors.push({
          orderId: "Unknown",
          reason: `Could not extract order ID from: "${firstCellContent}"`,
        });
      }
    }
  }

  // Generate summary log file
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5);
  const logFileName = `processing-summary-${timestamp}.log`;
  const logFilePath = path.join(__dirname, "..", "logs", logFileName);

  // Ensure logs directory exists
  const logsDir = path.join(__dirname, "..", "logs");
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }

  // Generate summary content
  let summaryContent = `PROCESSING SUMMARY
================================
Total rows processed: ${processingResults.totalRows}
Successfully processed: ${processingResults.successful.length}
Errors/Skipped: ${processingResults.errors.length}

SUCCESSFUL PROCESS SUMMARY (${processingResults.successful.length})
============================================
`;

  processingResults.successful.forEach((orderId, index) => {
    summaryContent += `${index + 1}. Order: ${orderId}\n`;
  });

  summaryContent += `\nProcessing Errors (${processingResults.errors.length})
--------------------------------
`;

  processingResults.errors.forEach((error, index) => {
    summaryContent += `${index + 1}. Order: ${error.orderId}, reason: ${
      error.reason
    }\n`;
  });

  // Write summary to log file
  fs.writeFileSync(logFilePath, summaryContent, "utf8");
  console.log(`\nProcessing summary written to: ${logFilePath}`);
  console.log(summaryContent);
});
