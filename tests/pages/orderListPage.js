const path = require("path");
const fs = require("fs");

// runtime base URL (strip trailing slash)
const BASE_URL = (process.env.BASE_URL || "https://diyaa.in").replace(
  /\/$/,
  ""
);

class OrderListPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    // table and button selectors
    this.tableSelector = "table#example";
    // the per-row button as provided in the user request for first row
    // generalize to any row by using tbody tr td button with the same classes
    this.rowButtonSelector = "td.sorting_1 > button.address-show-btn";
    // common popup/modal close selectors to try
    this.popupCloseSelectors = [
      "#addressShowModal > div > div > div.modal-footer > button",
      ".modal:visible button.close",
      '.modal:visible button:has-text("Close")',
      ".modal:visible .close",
      ".bootbox-close-button",
      ".swal2-close",
      'button[aria-label="Close"]',
      'button:has-text("OK")',
      'button:has-text("Close")',
    ];
  }

  // Open a new tab for the order sync page, click Sync with Shiprocket,
  async completeShiprocketForOrder(orderId) {
    if (!orderId) return { synced: false, reason: "no-order-id" };

    const targetUrl = `${BASE_URL}/inventory/order/${orderId}`;
    // open new tab
    const context = this.page.context();
    const newPage = await context.newPage();
    let selectedCarrier = null;

    try {
      await newPage.goto(targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: 15000,
      });

      try {
        const fetchSel =
          "body > div.wrapper > div.content-wrapper > section > div.row > div > div.row.col-mb-4 > div:nth-child(3) > div:nth-child(1) > button";
        await newPage.waitForSelector(fetchSel, {
          state: "visible",
          timeout: 5000,
        });
        // some actions trigger a native confirmation dialog; accept it if shown
        newPage.once("dialog", async (dialog) => {
          try {
            await dialog.accept();
          } catch (ee) {
            // ignore
          }
        });
        await newPage.click(fetchSel);
        // wait for fetch to run
        await newPage.waitForTimeout(3000);
      } catch (e) {
        // fallback small wait if selector not found
        await newPage.waitForTimeout(1500);
      }

      try {
        await newPage.waitForSelector("#save_order", {
          state: "visible",
          timeout: 5000,
        });
        // accept confirm/alert if the save triggers one
        newPage.once("dialog", async (dialog) => {
          try {
            await dialog.accept();
          } catch (ee) {
            // ignore
          }
        });
        await newPage.click("#save_order");
      } catch (e) {
        // if save button not found, ignore
      }

      try {
        // wait a bit for save operation to complete
        await newPage.waitForTimeout(3000);
      } catch (e) {
        // noop
      }

      return { fetched: true };
    } catch (e) {
      return { fetched: false, reason: e.message };
    } finally {
      // ensure tab is closed
      try {
        await newPage.close();
      } catch (e) {
        // ignore
      }
    }
  }

  // Wait for the order list table to be visible
  async waitForTable(timeout = 10000) {
    await this.page.waitForSelector(`${this.tableSelector} tbody tr`, {
      state: "visible",
      timeout,
    });
  }

  // Select 'synced' from status dropdown, 'All' from show dropdown, click Fetch and extract table rows
  async fetchSyncedOrders() {
    try {
      console.log("Starting synced orders fetch process...");

      // 1. Select 'synced' from status dropdown
      console.log("Selecting 'synced' from status dropdown...");
      await this.page.selectOption("#status", { value: "9042" }); // synced option value
      await this.page.waitForTimeout(500);

      // 2. Select 'All' from show dropdown
      console.log("Selecting 'All' from show dropdown...");
      await this.page.selectOption('select[name="example_length"]', {
        value: "-1",
      }); // All option value
      await this.page.waitForTimeout(500);

      // 3. Click Fetch button
      console.log("Clicking Fetch button...");
      await this.page.click("#fetch");

      // 4. Wait for fetch operation to complete
      console.log("Waiting for fetch operation to complete...");
      // Wait for any loading indicators to disappear or table to update
      await this.page.waitForTimeout(3000); // Initial wait

      // Optional: Wait for table to be updated/reloaded
      try {
        await this.page.waitForFunction(
          () => {
            const table = document.querySelector("table#example tbody");
            return table && table.children.length > 0;
          },
          { timeout: 10000 }
        );
      } catch (e) {
        console.log("Table check timeout, proceeding with extraction...");
      }

      // 5. Extract all table rows for further processing
      console.log("Extracting table rows...");
      const rows = await this.extractTableRows();

      console.log(`Successfully extracted ${rows.length} rows from the table`);
      return rows;
    } catch (error) {
      console.error("Error in fetchSyncedOrders:", error.message);
      throw error;
    }
  }

  // Extract all rows from the table and return structured data
  async extractTableRows() {
    await this.waitForTable();

    const rows = await this.page.$$eval(
      `${this.tableSelector} tbody tr`,
      (tableRows) => {
        return tableRows.map((row, index) => {
          const cells = row.querySelectorAll("td");
          const rowData = {
            rowIndex: index + 1,
            data: [],
          };

          // Extract text content from each cell
          cells.forEach((cell, cellIndex) => {
            rowData.data.push({
              cellIndex: cellIndex + 1,
              content: cell.textContent.trim(),
            });
          });

          return rowData;
        });
      }
    );

    return rows;
  }
}

module.exports = {
  OrderListPage,
};
