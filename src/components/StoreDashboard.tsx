import React, { useState, useEffect, useMemo, useDeferredValue } from "react";
import {
  Package,
  Plus,
  Search,
  ShoppingCart,
  History,
  Trash2,
  X,
  AlertCircle,
  Download,
  Upload,
  PackageX,
  FileText,
  Pencil,
  ArrowLeftRight,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { db } from "../firebase";
import {
  addDoc,
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  doc,
  deleteDoc,
  updateDoc,
  increment,
} from "firebase/firestore";
import NepaliDate from "nepali-date-converter";
import NepaliDatePicker from "./NepaliDatePicker";
import {
  STORE_CATEGORIES,
  StoreCategory,
  StoreProduct,
  StorePurchase,
  StoreUnusedItem,
  StoreSupplier,
  UserProfile,
} from "../types";
import { handleFirestoreError, OperationType } from "../App";

const UNUSED_DAYS_THRESHOLD = 45;

interface PurchaseItemRow {
  productName: string;
  quantity: number;
  costPrice?: number;
  vatEnabled?: boolean;
  category?: StoreCategory;
}

export default function StoreDashboard({
  profile,
  isAdmin,
  isMainAdmin,
}: {
  profile: UserProfile | null;
  isAdmin: boolean;
  isMainAdmin: boolean;
}) {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [logs, setLogs] = useState<StorePurchase[]>([]);
  const [unusedItems, setUnusedItems] = useState<StoreUnusedItem[]>([]);
  const [suppliers, setSuppliers] = useState<StoreSupplier[]>([]);
  const [activeTab, setActiveTab] = useState<
    "inventory" | "purchase" | "invoices" | "in" | "out" | "unused" | "order"
  >("inventory");
  const [searchTerm, setSearchTerm] = useState("");
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState("All");

  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    category: "",
    unit: "pcs",
    currentStock: 0,
    price: 0,
    bookPageNo: "",
  });

  const [isAddingLog, setIsAddingLog] = useState<"in" | "out" | false>(false);
  const [newLog, setNewLog] = useState<{
    items: { productName: string; quantity: number; costPrice: number }[];
    supplier?: string;
    category: StoreCategory;
    purchaseDate: string;
  }>({
    items: [{ productName: "", quantity: 0, costPrice: 0 }],
    supplier: "",
    category: "Store",
    purchaseDate: new Date().toISOString().split("T")[0],
  });

  const [isAddingPurchase, setIsAddingPurchase] = useState(false);
  const [newPurchase, setNewPurchase] = useState<{
    billNumber: string;
    supplier: string;
    category: StoreCategory;
    purchaseDate: string;
    items: PurchaseItemRow[];
    vatRate: number;
    discountAmount: number;
    manualVatAmount: number;
  }>({
    billNumber: "",
    supplier: "",
    category: "Store",
    purchaseDate: new Date().toISOString().split("T")[0],
    items: [{ productName: "", quantity: 0, costPrice: 0, vatEnabled: false }],
    vatRate: 13,
    discountAmount: 0,
    manualVatAmount: 0,
  });
  const [selectedInvoiceBillNumber, setSelectedInvoiceBillNumber] = useState<string | null>(null);

  const [logDateFilter, setLogDateFilter] = useState<"all" | "today" | "yesterday" | "custom">("all");
  const [logCustomDate, setLogCustomDate] = useState("");
  const [logCategoryFilter, setLogCategoryFilter] = useState<"All" | StoreCategory>("All");
  const [logItemFilter, setLogItemFilter] = useState("");

  const [purchaseDateFilter, setPurchaseDateFilter] = useState<"all" | "today" | "yesterday" | "custom">("all");
  const [purchaseCustomDate, setPurchaseCustomDate] = useState("");
  const [purchaseCategoryFilter, setPurchaseCategoryFilter] = useState<"All" | StoreCategory>("All");
  const [purchaseSupplierFilter, setPurchaseSupplierFilter] = useState("");
  const [purchaseItemFilter, setPurchaseItemFilter] = useState("");

  const [inventoryPage, setInventoryPage] = useState(1);
  const [purchasePage, setPurchasePage] = useState(1);
  const [logsPage, setLogsPage] = useState(1);
  const itemsPerPage = 25;

  useEffect(() => {
    setInventoryPage(1);
  }, [searchTerm, inventoryCategoryFilter]);

  useEffect(() => {
    setPurchasePage(1);
  }, [purchaseDateFilter, purchaseCustomDate, purchaseCategoryFilter, purchaseSupplierFilter, purchaseItemFilter]);

  useEffect(() => {
    setLogsPage(1);
  }, [activeTab, logDateFilter, logCustomDate, logCategoryFilter, logItemFilter]);

  const [orderCategoryFilter, setOrderCategoryFilter] = useState<"All" | StoreCategory>("All");

  const [isAddingUnused, setIsAddingUnused] = useState(false);
  const [newUnusedItem, setNewUnusedItem] = useState({
    productName: "",
    note: "",
  });

  const [productToDelete, setProductToDelete] = useState<string | null>(null);
  const [logToDelete, setLogToDelete] = useState<StorePurchase | null>(null);
  const [editingLog, setEditingLog] = useState<StorePurchase | null>(null);
  const [editLogForm, setEditLogForm] = useState<{
    productName: string;
    quantity: number;
    costPrice?: number;
    discountAmount?: number;
    supplier?: string;
    category: StoreCategory;
    purchaseDate: string;
    billNumber?: string;
  }>({
    productName: "",
    quantity: 0,
    costPrice: 0,
    discountAmount: 0,
    supplier: "",
    category: "Store",
    purchaseDate: new Date().toISOString().split("T")[0],
    billNumber: "",
  });
  const [billNumberToDelete, setBillNumberToDelete] = useState<string | null>(null);
  const [editingInvoiceBillNumber, setEditingInvoiceBillNumber] = useState<string | null>(null);
  const [editInvoiceForm, setEditInvoiceForm] = useState({ billNumber: "", supplier: "" });
  const [unusedToDelete, setUnusedToDelete] = useState<StoreUnusedItem | null>(
    null,
  );
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [editingProduct, setEditingProduct] = useState<StoreProduct | null>(null);
  const [editProductForm, setEditProductForm] = useState({
    name: "",
    category: "",
    unit: "pcs",
    price: 0,
    bookPageNo: "",
  });
  const [transferProduct, setTransferProduct] = useState<StoreProduct | null>(null);
  const [transferForm, setTransferForm] = useState<{ destProductId: string; quantity: number; remarks: string }>({
    destProductId: "",
    quantity: 1,
    remarks: "",
  });
  const [ledgerDateFrom, setLedgerDateFrom] = useState("");
  const [editingOpeningStock, setEditingOpeningStock] = useState<string | null>(null);
  const [ledgerDateTo, setLedgerDateTo] = useState("");
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportCategory, setExportCategory] = useState("All");
  const [exportDateFrom, setExportDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().split("T")[0];
  });
  const [exportDateTo, setExportDateTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [isInvoiceExportModalOpen, setIsInvoiceExportModalOpen] = useState(false);
  const [invoiceExportDateFrom, setInvoiceExportDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().split("T")[0];
  });
  const [invoiceExportDateTo, setInvoiceExportDateTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [invoiceExportBillNumber, setInvoiceExportBillNumber] = useState("All");
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribeProducts = onSnapshot(
      collection(db, "store_products"),
      (snapshot) => {
        setProducts(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as StoreProduct,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "store_products");
      },
    );

    // No limit: older entries would silently vanish from the whole screen
    // (filters, exports, ledgers) once newer ones pushed past the cap.
    // Use Settings → Delete Entries Older Than 6 Months to trim growth.
    const qLogs = query(
      collection(db, "store_purchases"),
      orderBy("purchaseDate", "desc"),
    );
    const unsubscribeLogs = onSnapshot(
      qLogs,
      (snapshot) => {
        setLogs(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as StorePurchase,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "store_purchases");
      },
    );

    const unsubscribeUnused = onSnapshot(
      collection(db, "store_unused_items"),
      (snapshot) => {
        setUnusedItems(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as StoreUnusedItem,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "store_unused_items");
      },
    );

    const unsubscribeSuppliers = onSnapshot(
      collection(db, "store_suppliers"),
      (snapshot) => {
        setSuppliers(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as StoreSupplier,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "store_suppliers");
      },
    );

    return () => {
      unsubscribeProducts();
      unsubscribeLogs();
      unsubscribeUnused();
      unsubscribeSuppliers();
    };
  }, []);

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    try {
      await addDoc(collection(db, "store_products"), newProduct);
      setIsAddingProduct(false);
      setNewProduct({
        name: "",
        category: "",
        unit: "pcs",
        currentStock: 0,
        price: 0,
        bookPageNo: "",
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "store_products");
    }
  };

  const handleDeleteProduct = async () => {
    if (!isMainAdmin || !productToDelete) return;
    try {
      await deleteDoc(doc(db, "store_products", productToDelete));
      setProductToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "store_products");
    }
  };

  const handleStartEditProduct = (product: StoreProduct) => {
    setEditProductForm({
      name: product.name,
      category: product.category || "",
      unit: product.unit || "pcs",
      price: product.price || 0,
      bookPageNo: product.bookPageNo || "",
    });
    setEditingProduct(product);
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingProduct) return;
    try {
      await updateDoc(doc(db, "store_products", editingProduct.id), {
        name: editProductForm.name,
        category: editProductForm.category,
        unit: editProductForm.unit,
        price: editProductForm.price,
        bookPageNo: editProductForm.bookPageNo,
      });
      setEditingProduct(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "store_products");
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !transferProduct) return;
    const { destProductId, quantity, remarks } = transferForm;
    if (quantity <= 0) return;
    if (quantity > transferProduct.currentStock) {
      alert(`Cannot transfer ${quantity} units — only ${transferProduct.currentStock} in stock. Stock cannot go negative.`);
      return;
    }
    const destProduct = products.find((p) => p.id === destProductId);
    if (!destProduct) return;
    try {
      await updateDoc(doc(db, "store_products", transferProduct.id), {
        currentStock: increment(-quantity),
      });
      await updateDoc(doc(db, "store_products", destProduct.id), {
        currentStock: increment(quantity),
      });
      await addDoc(collection(db, "store_purchases"), {
        type: "transfer",
        category: transferProduct.category as StoreCategory,
        toCategory: destProduct.category,
        productName: transferProduct.name,
        quantity,
        supplier: remarks,
        purchaseDate: new Date().toISOString(),
        recordedBy: profile?.displayName || "Admin",
      });
      setTransferProduct(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "store_products");
    }
  };

  const handleDeleteLog = async () => {
    if (!logToDelete) return;
    const canDelete =
      logToDelete.type === "purchase" ? isMainAdmin : isAdmin;
    if (!canDelete) return;
    try {
      await deleteDoc(doc(db, "store_purchases", logToDelete.id));

      const existingProduct = products.find(
        (p) => p.name.toLowerCase() === logToDelete.productName.toLowerCase()
      );
      if (existingProduct) {
        const quantityDelta =
          logToDelete.type !== "out" ? logToDelete.quantity : -logToDelete.quantity;
        await updateDoc(doc(db, "store_products", existingProduct.id), {
          currentStock: increment(-quantityDelta),
        });
      }

      setLogToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "store_purchases");
    }
  };

  const handleStartEditLog = (log: StorePurchase) => {
    setEditLogForm({
      productName: log.productName,
      quantity: log.quantity,
      costPrice: log.costPrice || 0,
      discountAmount: log.discountAmount || 0,
      supplier: log.supplier || "",
      category: log.category,
      purchaseDate: new Date(log.purchaseDate).toISOString().split("T")[0],
      billNumber: log.billNumber || "",
    });
    setEditingLog(log);
  };

  const handleUpdateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingLog) return;
    try {
      await updateDoc(doc(db, "store_purchases", editingLog.id), {
        category: editLogForm.category,
        productName: editLogForm.productName,
        quantity: editLogForm.quantity,
        costPrice: editLogForm.costPrice || 0,
        totalCost: editLogForm.quantity * (editLogForm.costPrice || 0),
        supplier: editLogForm.supplier || "",
        purchaseDate: new Date(editLogForm.purchaseDate).toISOString(),
        ...(editingLog.type === "purchase"
          ? {
              billNumber: editLogForm.billNumber || "",
              discountAmount: editLogForm.discountAmount || 0,
            }
          : {}),
      });

      const existingProduct = products.find(
        (p) => p.name.toLowerCase() === editLogForm.productName.toLowerCase()
      );
      if (existingProduct) {
        const oldDelta =
          editingLog.type !== "out" ? editingLog.quantity : -editingLog.quantity;
        const newDelta =
          editingLog.type !== "out" ? editLogForm.quantity : -editLogForm.quantity;
        await updateDoc(doc(db, "store_products", existingProduct.id), {
          currentStock: increment(newDelta - oldDelta),
        });
      }

      setEditingLog(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "store_purchases");
    }
  };

  const handleDeleteInvoice = async () => {
    if (!isAdmin || !billNumberToDelete) return;
    try {
      const invoiceLogs = logs.filter(
        (l) => l.type === "purchase" && l.billNumber === billNumberToDelete
      );
      await Promise.all(
        invoiceLogs.map((l) => deleteDoc(doc(db, "store_purchases", l.id)))
      );

      const stockDeltas = new Map<string, number>();
      for (const l of invoiceLogs) {
        const key = l.productName.toLowerCase();
        stockDeltas.set(key, (stockDeltas.get(key) || 0) + l.quantity);
      }
      await Promise.all(
        Array.from(stockDeltas.entries()).map(([nameLower, qty]) => {
          const existingProduct = products.find(
            (p) => p.name.toLowerCase() === nameLower
          );
          if (!existingProduct) return Promise.resolve();
          return updateDoc(doc(db, "store_products", existingProduct.id), {
            currentStock: increment(-qty),
          });
        })
      );

      setBillNumberToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "store_purchases");
    }
  };

  const handleStartEditInvoice = (billNumber: string) => {
    const invoiceLogs = logs.filter(
      (l) => l.type === "purchase" && l.billNumber === billNumber,
    );
    setEditInvoiceForm({
      billNumber,
      supplier: invoiceLogs[0]?.supplier || "",
    });
    setEditingInvoiceBillNumber(billNumber);
  };

  const handleUpdateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingInvoiceBillNumber) return;
    const newBillNumber = editInvoiceForm.billNumber.trim();
    if (!newBillNumber) return;

    const collides = logs.some(
      (l) =>
        l.type === "purchase" &&
        l.billNumber === newBillNumber &&
        l.billNumber !== editingInvoiceBillNumber,
    );
    if (newBillNumber !== editingInvoiceBillNumber && collides) {
      alert(`Invoice number "${newBillNumber}" is already in use by another invoice.`);
      return;
    }

    try {
      const invoiceLogs = logs.filter(
        (l) => l.type === "purchase" && l.billNumber === editingInvoiceBillNumber,
      );
      await Promise.all(
        invoiceLogs.map((l) =>
          updateDoc(doc(db, "store_purchases", l.id), {
            billNumber: newBillNumber,
            supplier: editInvoiceForm.supplier || "",
          }),
        ),
      );
      setEditingInvoiceBillNumber(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "store_purchases");
    }
  };

  const handleAddUnusedItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !newUnusedItem.productName) return;
    try {
      await addDoc(collection(db, "store_unused_items"), {
        productName: newUnusedItem.productName,
        note: newUnusedItem.note || "",
        addedAt: new Date().toISOString(),
        addedBy: profile?.displayName || "Admin",
      });
      setIsAddingUnused(false);
      setNewUnusedItem({ productName: "", note: "" });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "store_unused_items");
    }
  };

  const handleDeleteUnusedItem = async () => {
    if (!isAdmin || !unusedToDelete) return;
    try {
      await deleteDoc(doc(db, "store_unused_items", unusedToDelete.id));
      setUnusedToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "store_unused_items");
    }
  };

  const removeMatchingUnusedItems = async (productName: string) => {
    try {
      const matches = unusedItems.filter(
        (u) => u.productName.toLowerCase() === productName.toLowerCase(),
      );
      await Promise.all(
        matches.map((u) => deleteDoc(doc(db, "store_unused_items", u.id))),
      );
    } catch (error) {
      console.error("Failed to clear unused item entries:", error);
    }
  };

  const handleExport = async () => {
    let dataToExport = products;
    if (exportCategory !== "All") {
      dataToExport = products.filter((p) => p.category === exportCategory);
    }
    const fromDate = new Date(exportDateFrom);
    const toDate = new Date(exportDateTo + "T23:59:59");

    const getWeightedRate = (purchaseLogs: StorePurchase[]) => {
      const qty = purchaseLogs.reduce((sum, l) => sum + l.quantity, 0);
      if (qty === 0) return { rate: 0, rateInclVat: 0 };
      const cost = purchaseLogs.reduce((sum, l) => sum + (l.totalCost || 0), 0);
      const vat = purchaseLogs.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
      const discount = purchaseLogs.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
      return {
        rate: Math.max(0, cost - discount) / qty,
        rateInclVat: Math.max(0, cost + vat - discount) / qty,
      };
    };

    const rows = dataToExport.map((p) => {
      const productLogs = logs.filter(
        (l) =>
          l.productName === p.name &&
          new Date(l.purchaseDate) >= fromDate &&
          new Date(l.purchaseDate) <= toDate
      );
      const purchaseLogsInRange = productLogs.filter((l) => l.type === "purchase");
      const purchaseThisMonth = purchaseLogsInRange.reduce(
        (sum, l) => sum + l.quantity,
        0
      );
      const inThisMonth = productLogs
        .filter((l) => l.type === "in")
        .reduce((sum, l) => sum + l.quantity, 0);
      const outThisMonth = productLogs
        .filter((l) => l.type === "out")
        .reduce((sum, l) => sum + l.quantity, 0);
      const previousStock =
        p.currentStock - purchaseThisMonth - inThisMonth + outThisMonth;

      const allPurchaseLogs = logs.filter(
        (l) => l.type === "purchase" && l.productName === p.name
      );
      const purchaseRate = getWeightedRate(purchaseLogsInRange);
      const totalRate = getWeightedRate(allPurchaseLogs);

      return {
        "Item Name": p.name,
        "Previous Stock": previousStock,
        "Purchase This Month": purchaseThisMonth,
        "Purchase Rate": Number(purchaseRate.rateInclVat.toFixed(2)),
        "Purchase Total Value": Number(
          (purchaseThisMonth * purchaseRate.rateInclVat).toFixed(2)
        ),
        "Out This Month": outThisMonth,
        "In This Month": inThisMonth,
        "Total Current Stock": p.currentStock,
        "Total Rate": Number(totalRate.rateInclVat.toFixed(2)),
        "Total Value": Number((p.currentStock * totalRate.rateInclVat).toFixed(2)),
      };
    });

    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventory");
    XLSX.writeFile(
      wb,
      `inventory_${exportCategory}_${exportDateFrom}_to_${exportDateTo}.xlsx`
    );
    setIsExportModalOpen(false);
  };

  const handleExportInvoices = async () => {
    const fromDate = new Date(invoiceExportDateFrom);
    const toDate = new Date(invoiceExportDateTo + "T23:59:59");
    const XLSX = await import("xlsx");

    const inRangeLogs = logs.filter(
      (log) =>
        log.type === "purchase" &&
        log.billNumber &&
        new Date(log.purchaseDate) >= fromDate &&
        new Date(log.purchaseDate) <= toDate
    );

    if (invoiceExportBillNumber !== "All") {
      const billItems = inRangeLogs.filter(
        (log) => log.billNumber === invoiceExportBillNumber
      );
      const rows = billItems.map((l) => ({
        "Bill No.": l.billNumber,
        Date: new NepaliDate(new Date(l.purchaseDate)).format("YYYY-MM-DD"),
        Supplier: l.supplier || "-",
        "Product Name": l.productName,
        Quantity: l.quantity,
        "Rate": l.costPrice || 0,
        "Item Total": l.totalCost || 0,
        "VAT Rate": l.vatRate ? `${l.vatRate}%` : "-",
        "VAT Amount": l.vatAmount || 0,
        Discount: l.discountAmount || 0,
        "Item Grand Total": Math.max(0, (l.totalCost || 0) + (l.vatAmount || 0) - (l.discountAmount || 0)),
        "Recorded By": l.recordedBy,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Invoice");
      XLSX.writeFile(wb, `invoice_${invoiceExportBillNumber}.xlsx`);
      setIsInvoiceExportModalOpen(false);
      setInvoiceExportBillNumber("All");
      return;
    }

    const grouped = inRangeLogs.reduce<Record<string, StorePurchase[]>>(
      (acc, log) => {
        const key = log.billNumber as string;
        acc[key] = acc[key] ? [...acc[key], log] : [log];
        return acc;
      },
      {}
    );

    const rows = Object.entries(grouped).map(([billNumber, items]) => {
      const subtotal = items.reduce((sum, l) => sum + (l.totalCost || 0), 0);
      const vatTotal = items.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
      const discountTotal = items.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
      const first = items[0];
      return {
        "Bill No.": billNumber,
        Date: new NepaliDate(new Date(first.purchaseDate)).format("YYYY-MM-DD"),
        Supplier: first.supplier || "-",
        Items: items.length,
        Subtotal: subtotal,
        VAT: vatTotal,
        Discount: discountTotal,
        "Grand Total": Math.max(0, subtotal + vatTotal - discountTotal),
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoices");
    XLSX.writeFile(
      wb,
      `invoices_${invoiceExportDateFrom}_to_${invoiceExportDateTo}.xlsx`
    );
    setIsInvoiceExportModalOpen(false);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isAdmin) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const lines = text.split("\n").slice(1);
      for (const line of lines) {
        if (!line.trim()) continue;
        const [id, name, category, stock, unit, price] = line.split(",");
        if (name) {
          try {
            await addDoc(collection(db, "store_products"), {
              name,
              category: category || "Store",
              unit: unit || "pcs",
              currentStock: Number(stock) || 0,
              price: Number(price) || 0,
            });
          } catch (error) {
            console.error("Error importing product", error);
          }
        }
      }
      alert("Import completed successfully!");
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.readAsText(file);
  };

  const handleAddLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !isAddingLog) return;

    const validItems = newLog.items.filter(
      (it) =>
        it.productName.trim() &&
        (isAddingLog === "in" ? it.quantity !== 0 : it.quantity > 0)
    );
    if (validItems.length === 0) return;

    // "out" quantities are always positive (stock removed); "in" allows a
    // negative quantity too, as a downward stock adjustment. Either way,
    // stock can't go negative.
    for (const it of validItems) {
      const existing = products.find(
        (p) => p.name.toLowerCase() === it.productName.toLowerCase() && p.category === newLog.category
      );
      const resultingStock =
        isAddingLog === "out"
          ? (existing?.currentStock ?? 0) - it.quantity
          : (existing?.currentStock ?? 0) + it.quantity;
      if (resultingStock < 0) {
        alert(`Cannot adjust "${it.productName}" — stock cannot go negative (currently ${existing?.currentStock ?? 0}).`);
        return;
      }
    }

    try {
      for (const it of validItems) {
        const logData: Omit<StorePurchase, "id"> = {
          type: isAddingLog,
          category: newLog.category,
          productName: it.productName,
          quantity: it.quantity,
          costPrice: it.costPrice || 0,
          totalCost: it.quantity * (it.costPrice || 0),
          supplier: newLog.supplier || "",
          purchaseDate: new Date(newLog.purchaseDate).toISOString(),
          recordedBy: profile?.displayName || "Admin",
        };

        const existingProduct = products.find(
          (p) => p.name.toLowerCase() === it.productName.toLowerCase() && p.category === newLog.category
        );

        await addDoc(collection(db, "store_purchases"), logData);

        const quantityDelta = isAddingLog === "in" ? it.quantity : -it.quantity;

        if (existingProduct) {
          await updateDoc(doc(db, "store_products", existingProduct.id), {
            currentStock: increment(quantityDelta),
          });
        } else if (isAddingLog === "in") {
          await addDoc(collection(db, "store_products"), {
            name: it.productName,
            category: newLog.category,
            unit: "pcs",
            currentStock: it.quantity,
            price: 0,
          });
        }

        if (isAddingLog === "out") {
          await removeMatchingUnusedItems(it.productName);
        }
      }

      setIsAddingLog(false);
      setNewLog((prev) => ({
        items: [{ productName: "", quantity: 0, costPrice: 0 }],
        supplier: "",
        category: prev.category,
        purchaseDate: prev.purchaseDate,
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "store_purchases");
    }
  };

  const updateLogItemRow = (
    index: number,
    patch: Partial<{ productName: string; quantity: number; costPrice: number }>,
  ) => {
    setNewLog((prev) => ({
      ...prev,
      items: prev.items.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  };

  const addPurchaseItemRow = () => {
    setNewPurchase({
      ...newPurchase,
      items: [...newPurchase.items, { productName: "", quantity: 0, costPrice: 0, vatEnabled: false }],
    });
  };

  const removePurchaseItemRow = (index: number) => {
    setNewPurchase({
      ...newPurchase,
      items: newPurchase.items.filter((_, i) => i !== index),
    });
  };

  const updatePurchaseItemRow = (index: number, patch: Partial<PurchaseItemRow>) => {
    setNewPurchase({
      ...newPurchase,
      items: newPurchase.items.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  };

  // Purchases without a physical invoice yet get a unique NA1, NA2, ... number
  // instead of merging into one invoice under a shared literal "N/A"/"NA"
  // bill number. Triggered when the field is left blank or literally typed
  // as "na"/"n/a".
  const generateNaBillNumber = () => {
    let maxN = 0;
    logs.forEach((l) => {
      const m = /^NA(\d+)$/.exec(l.billNumber || "");
      if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
    });
    return `NA${maxN + 1}`;
  };

  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const validItems = newPurchase.items.filter(
      (item) => item.productName.trim() && item.quantity > 0,
    );
    if (validItems.length === 0) return;

    try {
      const typedBillNumber = newPurchase.billNumber.trim();
      const billNumber =
        !typedBillNumber || /^n\/?a$/i.test(typedBillNumber)
          ? generateNaBillNumber()
          : typedBillNumber;

      const itemBreakdowns = validItems.map((item) => {
        const itemTotal = item.quantity * (item.costPrice || 0);
        const vatAmount = item.vatEnabled
          ? itemTotal * (newPurchase.vatRate / 100)
          : 0;
        return { item, itemTotal, vatAmount, gross: itemTotal + vatAmount };
      });
      const totalGross = itemBreakdowns.reduce((sum, b) => sum + b.gross, 0);
      const totalDiscount = Math.max(
        0,
        Math.min(newPurchase.discountAmount || 0, totalGross),
      );
      let remainingDiscount = Math.round(totalDiscount * 100) / 100;
      // Manual VAT (typed directly, independent of the per-item VAT
      // checkbox/rate) is distributed across items the same way as
      // discount, so ledger/invoice totals -- which sum each item's
      // vatAmount -- stay accurate.
      const totalManualVat = Math.max(0, newPurchase.manualVatAmount || 0);
      let remainingManualVat = Math.round(totalManualVat * 100) / 100;
      const lastPositiveIdx = itemBreakdowns.reduce(
        (last, b, idx) => (b.gross > 0 ? idx : last),
        -1,
      );

      for (let idx = 0; idx < itemBreakdowns.length; idx++) {
        const { item, itemTotal, vatAmount, gross } = itemBreakdowns[idx];
        let itemDiscount = 0;
        if (totalDiscount > 0 && totalGross > 0 && gross > 0) {
          if (idx === lastPositiveIdx) {
            itemDiscount = Math.max(0, Math.round(remainingDiscount * 100) / 100);
          } else {
            itemDiscount = Math.round(((gross / totalGross) * totalDiscount) * 100) / 100;
            remainingDiscount = Math.max(0, remainingDiscount - itemDiscount);
          }
        }
        let itemManualVat = 0;
        if (totalManualVat > 0 && totalGross > 0 && gross > 0) {
          if (idx === lastPositiveIdx) {
            itemManualVat = Math.max(0, Math.round(remainingManualVat * 100) / 100);
          } else {
            itemManualVat = Math.round(((gross / totalGross) * totalManualVat) * 100) / 100;
            remainingManualVat = Math.max(0, remainingManualVat - itemManualVat);
          }
        }
        const finalVatAmount = vatAmount + itemManualVat;
        const itemCategory = item.category || newPurchase.category;
        const logData: Omit<StorePurchase, "id"> = {
          type: "purchase",
          category: itemCategory,
          productName: item.productName,
          quantity: item.quantity,
          costPrice: item.costPrice || 0,
          totalCost: itemTotal,
          supplier: newPurchase.supplier || "",
          billNumber,
          purchaseDate: new Date(newPurchase.purchaseDate).toISOString(),
          recordedBy: profile?.displayName || "Admin",
          ...(finalVatAmount > 0
            ? { vatAmount: finalVatAmount, ...(item.vatEnabled ? { vatRate: newPurchase.vatRate } : {}) }
            : {}),
          ...(itemDiscount > 0 ? { discountAmount: itemDiscount } : {}),
        };

        await addDoc(collection(db, "store_purchases"), logData);

        const existingProduct = products.find(
          (p) => p.name.toLowerCase() === item.productName.toLowerCase(),
        );

        if (existingProduct) {
          await updateDoc(doc(db, "store_products", existingProduct.id), {
            currentStock: increment(item.quantity),
          });
        } else {
          await addDoc(collection(db, "store_products"), {
            name: item.productName,
            category: itemCategory,
            unit: "pcs",
            currentStock: item.quantity,
            price: 0,
          });
        }
      }

      const supplierName = newPurchase.supplier.trim();
      if (
        supplierName &&
        !suppliers.some((s) => s.name.toLowerCase() === supplierName.toLowerCase())
      ) {
        await addDoc(collection(db, "store_suppliers"), { name: supplierName });
      }

      setIsAddingPurchase(false);
      setNewPurchase((prev) => ({
        billNumber: "",
        supplier: "",
        category: prev.category,
        purchaseDate: prev.purchaseDate,
        items: [{ productName: "", quantity: 0, costPrice: 0, vatEnabled: false }],
        vatRate: prev.vatRate,
        discountAmount: 0,
        manualVatAmount: 0,
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "store_purchases");
    }
  };

  const getProductInventoryValue = (product: StoreProduct) => {
    const purchaseLogs = logs.filter(
      (l) => l.type === "purchase" && l.productName === product.name,
    );
    const quantity = purchaseLogs.reduce((sum, l) => sum + l.quantity, 0);
    const cost = purchaseLogs.reduce((sum, l) => sum + (l.totalCost || 0), 0);
    const vat = purchaseLogs.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
    const discount = purchaseLogs.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
    const rateInclVat =
      quantity > 0 ? Math.max(0, cost + vat - discount) / quantity : product.price || 0;
    return product.currentStock * rateInclVat;
  };

  const getStockBadgeClass = (stock: number) => {
    if (stock <= 0) return "bg-rose-50 text-rose-700 border-rose-100";
    if (stock < 10) return "bg-amber-50 text-amber-700 border-amber-100";
    return "bg-emerald-50 text-emerald-700 border-emerald-100";
  };

  const inventoryCategories = ["All", ...STORE_CATEGORIES];

  const deferredSearchTerm = useDeferredValue(searchTerm);
  const deferredPurchaseItemFilter = useDeferredValue(purchaseItemFilter);
  const deferredPurchaseSupplierFilter = useDeferredValue(purchaseSupplierFilter);
  const deferredLogItemFilter = useDeferredValue(logItemFilter);

  const filteredProducts = useMemo(() => {
    const term = deferredSearchTerm.trim().toLowerCase();
    return products
      .filter((p) => {
        const matchesSearch =
          !term ||
          p.name.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term);
        const matchesCategory =
          inventoryCategoryFilter === "All" ||
          p.category === inventoryCategoryFilter;
        return matchesSearch && matchesCategory;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, deferredSearchTerm, inventoryCategoryFilter]);

  const paginatedProducts = useMemo(() => {
    return filteredProducts.slice(
      (inventoryPage - 1) * itemsPerPage,
      inventoryPage * itemsPerPage,
    );
  }, [filteredProducts, inventoryPage, itemsPerPage]);

  // getProductInventoryValue scans the full logs array per product; the
  // desktop and mobile layouts each call it per row, doubling the work.
  // Computed once per visible page instead.
  const inventoryValueById = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of paginatedProducts) map.set(p.id, getProductInventoryValue(p));
    return map;
  }, [paginatedProducts, logs]);

  const matchesDateFilter = (
    dateVal: any,
    filter: "all" | "today" | "yesterday" | "custom",
    customDate: string,
  ) => {
    if (filter === "all") return true;
    const d = new Date(dateVal);
    const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    if (filter === "today") return sameDay(d, new Date());
    if (filter === "yesterday") {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      return sameDay(d, y);
    }
    if (filter === "custom") return customDate ? sameDay(d, new Date(customDate)) : true;
    return true;
  };

  const getBookPageNo = (productName: string, category: string) => {
    // Prefer the exact name+category match, but fall back to name-only so
    // older entries with a mismatched or missing category still show it.
    // Names are compared trimmed/case-insensitively to survive typos.
    const norm = (s: string) => s.trim().toLowerCase();
    const target = norm(productName);
    const exact = products.find(
      (p) => norm(p.name) === target && p.category === category,
    );
    if (exact?.bookPageNo) return exact.bookPageNo;
    const byName = products.find(
      (p) => norm(p.name) === target && p.bookPageNo,
    );
    return byName?.bookPageNo || "";
  };

  const getCurrentStockFor = (productName: string, category: string) => {
    const norm = (s: string) => s.trim().toLowerCase();
    const target = norm(productName);
    const exact = products.find(
      (p) => norm(p.name) === target && p.category === category,
    );
    if (exact) return exact;
    return products.find((p) => norm(p.name) === target);
  };

  // Newest date first; entries on the same date ordered by book page number
  // ascending (entries without a page number go last)
  const compareByDateThenPage = (a: StorePurchase, b: StorePurchase) => {
    const dayA = new Date(a.purchaseDate).toDateString();
    const dayB = new Date(b.purchaseDate).toDateString();
    if (dayA !== dayB) {
      return new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime();
    }
    const pageA = parseInt(getBookPageNo(a.productName, a.category), 10);
    const pageB = parseInt(getBookPageNo(b.productName, b.category), 10);
    if (isNaN(pageA) && isNaN(pageB)) return 0;
    if (isNaN(pageA)) return 1;
    if (isNaN(pageB)) return -1;
    return pageA - pageB;
  };

  const allItemNames = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.name) set.add(p.name);
    });
    logs.forEach((l) => {
      if (l.productName) set.add(l.productName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products, logs]);

  const visibleLogs = useMemo(() => {
    const itemTerm = deferredLogItemFilter.trim().toLowerCase();
    return logs
      .filter(
        (l) =>
          l.type === activeTab &&
          (logCategoryFilter === "All" || l.category === logCategoryFilter) &&
          (itemTerm === "" ||
            (l.productName || "").toLowerCase().includes(itemTerm)) &&
          matchesDateFilter(l.purchaseDate, logDateFilter, logCustomDate),
      )
      .sort(compareByDateThenPage);
  }, [logs, activeTab, logCategoryFilter, deferredLogItemFilter, logDateFilter, logCustomDate, products]);

  const paginatedLogs = useMemo(() => {
    return visibleLogs.slice(
      (logsPage - 1) * itemsPerPage,
      logsPage * itemsPerPage,
    );
  }, [visibleLogs, logsPage, itemsPerPage]);

  const visiblePurchases = useMemo(() => {
    const itemTerm = deferredPurchaseItemFilter.trim().toLowerCase();
    const supplierTerm = deferredPurchaseSupplierFilter.trim().toLowerCase();
    return logs
      .filter(
        (l) =>
          l.type === "purchase" &&
          (purchaseCategoryFilter === "All" || l.category === purchaseCategoryFilter) &&
          (itemTerm === "" ||
            (l.productName || "").toLowerCase().includes(itemTerm)) &&
          (supplierTerm === "" ||
            (l.supplier || "").toLowerCase().includes(supplierTerm)) &&
          matchesDateFilter(l.purchaseDate, purchaseDateFilter, purchaseCustomDate),
      )
      .sort(compareByDateThenPage);
  }, [logs, purchaseCategoryFilter, deferredPurchaseItemFilter, deferredPurchaseSupplierFilter, purchaseDateFilter, purchaseCustomDate, products]);

  const paginatedPurchases = useMemo(() => {
    return visiblePurchases.slice(
      (purchasePage - 1) * itemsPerPage,
      purchasePage * itemsPerPage,
    );
  }, [visiblePurchases, purchasePage, itemsPerPage]);

  // Invoices group every purchase line by bill number. This used to be
  // recomputed inline on every render (twice, once per desktop/mobile
  // layout) over the full unbounded logs array, which made every
  // keystroke anywhere in Store lag once logs grew past a few hundred.
  const invoiceEntries = useMemo(() => {
    const grouped: Record<string, StorePurchase[]> = {};
    for (const log of logs) {
      if (log.type !== "purchase" || !log.billNumber) continue;
      (grouped[log.billNumber] ??= []).push(log);
    }
    return Object.entries(grouped);
  }, [logs]);

  // Serial numbers restart at 1 for each date (lists are sorted by date)
  const dailySerials = (list: StorePurchase[]) => {
    const serials = new Map<string, number>();
    let day = "";
    let n = 0;
    for (const l of list) {
      const d = new Date(l.purchaseDate).toDateString();
      if (d !== day) {
        day = d;
        n = 0;
      }
      n++;
      serials.set(l.id, n);
    }
    return serials;
  };
  const logSerials = dailySerials(visibleLogs);
  const purchaseSerials = dailySerials(visiblePurchases);

  // Fast-moving = 3 or more Items Out entries in the last 30 days.
  // Fast movers need reordering at stock <= 2; normal items at stock 0.
  const FAST_MOVING_OUT_ENTRIES = 3;
  const isFastMoving = (productName: string) => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return (
      logs.filter(
        (l) =>
          l.type === "out" &&
          l.productName.toLowerCase() === productName.toLowerCase() &&
          new Date(l.purchaseDate).getTime() >= cutoff,
      ).length >= FAST_MOVING_OUT_ENTRIES
    );
  };

  // These scan the full logs array once per product (fast-moving check,
  // last-out-date) and ran unconditionally on every render regardless of
  // active tab -- fine when logs was capped at 500, but O(products x logs)
  // on every click once that cap was removed. Memoized so they only
  // recompute when the underlying data actually changes.
  const reorderProducts = useMemo(
    () =>
      products
        .filter((p) => {
          if (orderCategoryFilter !== "All" && p.category !== orderCategoryFilter) return false;
          return isFastMoving(p.name) ? p.currentStock <= 2 : p.currentStock <= 0;
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [products, logs, orderCategoryFilter],
  );

  const getLastOutDate = (productName: string) => {
    const outLogs = logs.filter(
      (l) =>
        l.type === "out" &&
        l.productName.toLowerCase() === productName.toLowerCase(),
    );
    if (outLogs.length === 0) return null;
    return outLogs.reduce(
      (latest, l) =>
        new Date(l.purchaseDate) > new Date(latest) ? l.purchaseDate : latest,
      outLogs[0].purchaseDate,
    );
  };

  const autoUnusedProducts = useMemo(
    () =>
      products.filter((p) => {
        if (p.currentStock <= 0) return false;
        const lastOutDate = getLastOutDate(p.name);
        if (!lastOutDate) return true;
        const daysSince =
          (Date.now() - new Date(lastOutDate).getTime()) / (1000 * 60 * 60 * 24);
        return daysSince > UNUSED_DAYS_THRESHOLD;
      }),
    [products, logs],
  );

  const manualUnusedItems = useMemo(
    () =>
      unusedItems.filter(
        (u) =>
          !logs.some(
            (l) =>
              l.type === "out" &&
              l.productName.toLowerCase() === u.productName.toLowerCase() &&
              new Date(l.purchaseDate) > new Date(u.addedAt),
          ),
      ),
    [unusedItems, logs],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 font-sans tracking-tight">
            Store Management
          </h1>
          <p className="text-gray-500 font-medium">
            Manage inventory and purchase entries.
          </p>
        </div>

        <div className="flex gap-2 w-full md:w-auto min-w-0 overflow-x-auto pb-2 md:pb-0 -mx-4 px-4 md:mx-0 md:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setActiveTab("inventory")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "inventory"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <Package className="w-4 h-4 inline-block mr-2" />
            Inventory
          </button>
          <button
            onClick={() => setActiveTab("purchase")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "purchase"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <ShoppingCart className="w-4 h-4 inline-block mr-2" />
            Purchase Entry
          </button>
          <button
            onClick={() => setActiveTab("invoices")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "invoices"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <FileText className="w-4 h-4 inline-block mr-2" />
            Invoices
          </button>
          <button
            onClick={() => setActiveTab("in")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "in"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <ShoppingCart className="w-4 h-4 inline-block mr-2" />
            Items In
          </button>
          <button
            onClick={() => setActiveTab("out")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "out"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <History className="w-4 h-4 inline-block mr-2" />
            Items Out
          </button>
          <button
            onClick={() => setActiveTab("unused")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "unused"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <PackageX className="w-4 h-4 inline-block mr-2" />
            Unused Items
          </button>
          <button
            onClick={() => setActiveTab("order")}
            className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === "order"
                ? "bg-slate-900 text-white shadow-lg shadow-slate-900/20"
                : "bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            <AlertCircle className="w-4 h-4 inline-block mr-2" />
            Purchase Order
          </button>
        </div>
      </div>

      {activeTab === "inventory" && (
        <div className="space-y-4">
          <div className="bg-white border border-gray-100 rounded-lg shadow-sm">
            <div className="p-4 border-b border-gray-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row gap-3 flex-1 min-w-0">
                <div className="relative w-full sm:max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search inventory..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-transparent rounded-lg focus:ring-2 focus:ring-emerald-500 focus:bg-white outline-none text-sm font-medium"
                  />
                </div>

                <div className="flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {inventoryCategories.map((category) => {
                    const isActive = inventoryCategoryFilter === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setInventoryCategoryFilter(category)}
                        className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors ${
                          isActive
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isAdmin && (
                <div className="flex gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <input
                    type="file"
                    accept=".csv"
                    className="hidden"
                    ref={fileInputRef}
                    onChange={handleImport}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold hover:bg-gray-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap text-sm"
                  >
                    <Upload className="w-4 h-4" /> Import
                  </button>
                  <button
                    onClick={() => setIsExportModalOpen(true)}
                    className="px-3 py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold hover:bg-gray-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap text-sm"
                  >
                    <Download className="w-4 h-4" /> Export
                  </button>
                  <button
                    onClick={() => setIsAddingProduct(true)}
                    className="px-3 py-2 bg-emerald-500 text-white rounded-lg font-bold hover:bg-emerald-600 transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 whitespace-nowrap text-sm"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex flex-wrap items-center gap-3 text-xs font-bold text-gray-500">
              <span>{filteredProducts.length} shown</span>
              <span>{products.length} total</span>
              <span>
                {products.filter((product) => product.currentStock < 10).length} low stock
              </span>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white">
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase">
                      Product
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase">
                      Category
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase text-right">
                      Stock
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase">
                      Unit
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase text-right">
                      Page No
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase text-right">
                      Price
                    </th>
                    <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase text-right">
                      Value
                    </th>
                    {isAdmin && (
                      <th className="px-4 py-3 text-[11px] font-bold text-gray-500 uppercase text-right">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginatedProducts.map((product) => {
                    const inventoryValue = inventoryValueById.get(product.id) ?? 0;
                    return (
                      <tr
                        key={product.id}
                        onClick={() => setSelectedProduct(product)}
                        className="group cursor-pointer hover:bg-emerald-50/40 transition-colors"
                      >
                        <td className="px-4 py-3 min-w-[260px]">
                          <div className="font-bold text-sm text-gray-900 leading-snug">
                            {product.name}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                            {product.category || "Uncategorized"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-flex justify-end min-w-16 px-2.5 py-1 rounded-lg border text-xs font-bold ${getStockBadgeClass(product.currentStock)}`}
                          >
                            {product.currentStock}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-gray-500">
                          {product.unit}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-medium text-gray-600">
                          {product.bookPageNo || "-"}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-medium text-gray-600">
                          Rs. {product.price || 0}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-emerald-700">
                          {inventoryValue > 0 ? `Rs. ${inventoryValue.toFixed(2)}` : "-"}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStartEditProduct(product);
                                }}
                                className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                                title="Edit product"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTransferProduct(product);
                                  const firstOther = products.find((p) => p.id !== product.id);
                                  setTransferForm({ destProductId: firstOther?.id || "", quantity: 1, remarks: "" });
                                }}
                                className="p-2 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                                title="Transfer stock"
                              >
                                <ArrowLeftRight className="w-4 h-4" />
                              </button>
                              {isMainAdmin && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProductToDelete(product.id);
                                  }}
                                  className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                  title="Delete product"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-gray-100">
              {paginatedProducts.map((product) => {
                const inventoryValue = inventoryValueById.get(product.id) ?? 0;
                return (
                  <div key={product.id} className="p-4 bg-white">
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(product)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-gray-900 leading-snug">
                            {product.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-gray-500">
                            <span>{product.category || "Uncategorized"}</span>
                            <span>{product.unit}</span>
                            <span>Rs. {product.price || 0}</span>
                            {product.bookPageNo && <span>Page {product.bookPageNo}</span>}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-1 rounded-lg border text-xs font-bold ${getStockBadgeClass(product.currentStock)}`}
                        >
                          {product.currentStock}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs font-bold">
                        <span className="text-gray-500">Inventory value</span>
                        <span className="text-emerald-700">
                          {inventoryValue > 0 ? `Rs. ${inventoryValue.toFixed(2)}` : "-"}
                        </span>
                      </div>
                    </button>
                    {isAdmin && (
                      <div className="mt-3 flex items-center gap-2 flex-wrap">
                        <button
                          onClick={() => handleStartEditProduct(product)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-600 bg-indigo-50 rounded-lg hover:bg-indigo-100 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => {
                            setTransferProduct(product);
                            const firstOther = products.find((p) => p.id !== product.id);
                            setTransferForm({ destProductId: firstOther?.id || "", quantity: 1, remarks: "" });
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-600 bg-emerald-50 rounded-lg hover:bg-emerald-100 transition-colors"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer
                        </button>
                        {isMainAdmin && (
                          <button
                            onClick={() => setProductToDelete(product.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-600 bg-red-50 rounded-lg hover:bg-red-100 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredProducts.length === 0 && (
              <div className="p-8 text-center text-sm font-medium text-gray-500">
                No products found
              </div>
            )}

            {filteredProducts.length > itemsPerPage && (
              <div className="px-4 py-3 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-gray-500">
                  Showing <span className="font-bold text-gray-800">{(inventoryPage - 1) * itemsPerPage + 1}</span> to{" "}
                  <span className="font-bold text-gray-800">{Math.min(inventoryPage * itemsPerPage, filteredProducts.length)}</span> of{" "}
                  <span className="font-bold text-gray-800">{filteredProducts.length}</span> products
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setInventoryPage((p) => Math.max(1, p - 1))}
                    disabled={inventoryPage === 1}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-bold text-gray-600 px-2">
                    Page {inventoryPage} of {Math.ceil(filteredProducts.length / itemsPerPage) || 1}
                  </span>
                  <button
                    onClick={() => setInventoryPage((p) => Math.min(Math.ceil(filteredProducts.length / itemsPerPage) || 1, p + 1))}
                    disabled={inventoryPage >= Math.ceil(filteredProducts.length / itemsPerPage)}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {(activeTab === "in" || activeTab === "out") && (
        <div className="space-y-6">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                onClick={() => setIsAddingLog(activeTab)}
                className={`px-6 py-3 text-white rounded-xl font-bold transition-all shadow-lg flex items-center justify-center gap-2 ${
                  activeTab === "in"
                    ? "bg-indigo-500 hover:bg-indigo-600 shadow-indigo-500/20"
                    : "bg-rose-500 hover:bg-rose-600 shadow-rose-500/20"
                }`}
              >
                <ShoppingCart className="w-5 h-5" /> New {activeTab === "in" ? "Items In" : "Items Out"} Entry
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl sm:rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-gray-900">
                {activeTab === "in" ? "Items In History" : "Items Out History"}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={logDateFilter}
                  onChange={(e) => setLogDateFilter(e.target.value as typeof logDateFilter)}
                  className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="all">All Dates</option>
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="custom">Pick Date…</option>
                </select>
                {logDateFilter === "custom" && (
                  <input
                    type="date"
                    value={logCustomDate}
                    onChange={(e) => setLogCustomDate(e.target.value)}
                    className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}
                <select
                  value={logCategoryFilter}
                  onChange={(e) => setLogCategoryFilter(e.target.value as typeof logCategoryFilter)}
                  className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {STORE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={logItemFilter}
                    onChange={(e) => setLogItemFilter(e.target.value)}
                    placeholder="Search item…"
                    list="log-item-filter-list"
                    className="pl-9 pr-7 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 w-40"
                  />
                  {logItemFilter && (
                    <button
                      type="button"
                      onClick={() => setLogItemFilter("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title="Clear item filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <datalist id="log-item-filter-list">
                    {allItemNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pl-6">
                      S.No
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Product
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Category
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Page No
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Quantity
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Current Stock
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      {activeTab === "in" ? "Returned By" : "Ordered By"}
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                      Recorded By
                    </th>
                    {isAdmin && (
                      <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginatedLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="hover:bg-gray-50/50 transition-colors"
                    >
                      <td className="p-4 pl-6 font-medium text-gray-500">
                        {logSerials.get(log.id)}
                      </td>
                      <td className="p-4 font-medium text-gray-900 whitespace-nowrap">
                        {new NepaliDate(new Date(log.purchaseDate)).format("YYYY-MM-DD")}
                      </td>
                      <td className="p-4 font-medium text-gray-900">
                        {log.productName}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.category}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {getBookPageNo(log.productName, log.category) || "-"}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.quantity}
                      </td>
                      <td className="p-4 font-medium">
                        {(() => {
                          const p = getCurrentStockFor(log.productName, log.category);
                          if (!p) return <span className="text-gray-400">-</span>;
                          return (
                            <span className={p.currentStock > 0 ? "text-emerald-600" : "text-rose-600"}>
                              {p.currentStock} {p.unit}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.supplier || "-"}
                      </td>
                      <td className="p-4 pr-6 text-gray-400 text-sm">
                        {log.recordedBy}
                      </td>
                      {isAdmin && (
                        <td className="p-4 pr-6">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleStartEditLog(log)}
                              className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                              title="Edit entry"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setLogToDelete(log)}
                              className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              title="Delete entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  {visibleLogs.length === 0 && (
                    <tr>
                      <td colSpan={isAdmin ? 10 : 9} className="p-8 text-center text-gray-500">
                        No history found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden divide-y divide-gray-100">
              {paginatedLogs.map((log) => (
                <div key={log.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-gray-900 leading-snug">
                        <span className="text-gray-400 mr-1">#{logSerials.get(log.id)}</span>
                        {log.productName}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-gray-500">
                        <span>{new NepaliDate(new Date(log.purchaseDate)).format("YYYY-MM-DD")}</span>
                        <span>&middot;</span>
                        <span>{log.category}</span>
                        {getBookPageNo(log.productName, log.category) && (
                          <>
                            <span>&middot;</span>
                            <span>Page {getBookPageNo(log.productName, log.category)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 text-xs font-bold">
                        Qty {log.quantity}
                      </span>
                      {(() => {
                        const p = getCurrentStockFor(log.productName, log.category);
                        if (!p) return null;
                        return (
                          <span className={`text-[11px] font-bold ${p.currentStock > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                            Stock: {p.currentStock} {p.unit}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-gray-500">
                      <span className="font-bold">
                        {activeTab === "in" ? "Returned by" : "Ordered by"}:
                      </span>{" "}
                      {log.supplier || "-"}
                      <span className="ml-2 text-gray-400">by {log.recordedBy}</span>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleStartEditLog(log)}
                          className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Edit entry"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setLogToDelete(log)}
                          className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {visibleLogs.length === 0 && (
                <div className="p-8 text-center text-sm font-medium text-gray-500">
                  No history found
                </div>
              )}
            </div>

            {visibleLogs.length > itemsPerPage && (
              <div className="px-4 py-3 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-gray-500">
                  Showing <span className="font-bold text-gray-800">{(logsPage - 1) * itemsPerPage + 1}</span> to{" "}
                  <span className="font-bold text-gray-800">{Math.min(logsPage * itemsPerPage, visibleLogs.length)}</span> of{" "}
                  <span className="font-bold text-gray-800">{visibleLogs.length}</span> entries
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                    disabled={logsPage === 1}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-bold text-gray-600 px-2">
                    Page {logsPage} of {Math.ceil(visibleLogs.length / itemsPerPage) || 1}
                  </span>
                  <button
                    onClick={() => setLogsPage((p) => Math.min(Math.ceil(visibleLogs.length / itemsPerPage) || 1, p + 1))}
                    disabled={logsPage >= Math.ceil(visibleLogs.length / itemsPerPage)}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "purchase" && (
        <div className="space-y-6">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                onClick={() => setIsAddingPurchase(true)}
                className="px-6 py-3 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl font-bold transition-all shadow-lg shadow-indigo-500/20 flex items-center justify-center gap-2"
              >
                <ShoppingCart className="w-5 h-5" /> New Purchase Entry
              </button>
            </div>
          )}

          <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-900">
                Purchase Entry History
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={purchaseDateFilter}
                  onChange={(e) => setPurchaseDateFilter(e.target.value as typeof purchaseDateFilter)}
                  className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="all">All Dates</option>
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="custom">Pick Date…</option>
                </select>
                {purchaseDateFilter === "custom" && (
                  <input
                    type="date"
                    value={purchaseCustomDate}
                    onChange={(e) => setPurchaseCustomDate(e.target.value)}
                    className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}
                <select
                  value={purchaseCategoryFilter}
                  onChange={(e) => setPurchaseCategoryFilter(e.target.value as typeof purchaseCategoryFilter)}
                  className="px-3 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {STORE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={purchaseItemFilter}
                    onChange={(e) => setPurchaseItemFilter(e.target.value)}
                    placeholder="Search item…"
                    list="purchase-item-filter-list"
                    className="pl-9 pr-7 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 w-40"
                  />
                  {purchaseItemFilter && (
                    <button
                      type="button"
                      onClick={() => setPurchaseItemFilter("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title="Clear item filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <datalist id="purchase-item-filter-list">
                    {allItemNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={purchaseSupplierFilter}
                    onChange={(e) => setPurchaseSupplierFilter(e.target.value)}
                    placeholder="Search vendor…"
                    list="purchase-supplier-filter-list"
                    className="pl-9 pr-7 py-2 bg-gray-50 rounded-xl text-sm font-medium border-none outline-none focus:ring-2 focus:ring-indigo-500 w-40"
                  />
                  {purchaseSupplierFilter && (
                    <button
                      type="button"
                      onClick={() => setPurchaseSupplierFilter("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title="Clear vendor filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <datalist id="purchase-supplier-filter-list">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pl-6">
                      S.No
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Bill No.
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Category
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Product
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Page No
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Quantity
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Current Stock
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Rate
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Total Amount
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      VAT
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Discount
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Final Amount
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Supplier
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                      Recorded By
                    </th>
                    {isAdmin && (
                      <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginatedPurchases.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-4 pl-6 font-medium text-gray-500">
                        {purchaseSerials.get(log.id)}
                      </td>
                      <td className="p-4 font-medium text-gray-900 whitespace-nowrap">
                        {new NepaliDate(new Date(log.purchaseDate)).format("YYYY-MM-DD")}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.billNumber || "-"}
                      </td>
                      <td className="p-4">
                        <span className="inline-flex px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                          {log.category || "-"}
                        </span>
                      </td>
                      <td className="p-4 font-medium text-gray-900">
                        {log.productName}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {getBookPageNo(log.productName, log.category) || "-"}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.quantity}
                      </td>
                      <td className="p-4 font-medium">
                        {(() => {
                          const p = getCurrentStockFor(log.productName, log.category);
                          if (!p) return <span className="text-gray-400">-</span>;
                          return (
                            <span className={p.currentStock > 0 ? "text-emerald-600" : "text-rose-600"}>
                              {p.currentStock} {p.unit}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.costPrice ? `Rs. ${log.costPrice}` : "-"}
                      </td>
                      <td className="p-4 font-medium text-gray-700">
                        {log.totalCost ? `Rs. ${log.totalCost}` : "-"}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.vatAmount ? `Rs. ${log.vatAmount.toFixed(2)} (${log.vatRate}%)` : "-"}
                      </td>
                      <td className="p-4 font-medium text-rose-600">
                        {log.discountAmount ? `- Rs. ${log.discountAmount.toFixed(2)}` : "-"}
                      </td>
                      <td className="p-4 font-bold text-emerald-600">
                        {log.totalCost !== undefined && (log.totalCost > 0 || log.vatAmount)
                          ? `Rs. ${Math.max(0, (log.totalCost || 0) + (log.vatAmount || 0) - (log.discountAmount || 0)).toFixed(2)}`
                          : "-"}
                      </td>
                      <td className="p-4 font-medium text-gray-500">
                        {log.supplier || "-"}
                      </td>
                      <td className="p-4 pr-6 text-gray-400 text-sm">
                        {log.recordedBy}
                      </td>
                      {isAdmin && (
                        <td className="p-4 pr-6">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleStartEditLog(log)}
                              className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                              title="Edit entry"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {isMainAdmin && (
                              <button
                                onClick={() => setLogToDelete(log)}
                                className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Delete entry"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  {visiblePurchases.length === 0 && (
                    <tr>
                      <td colSpan={isAdmin ? 16 : 15} className="p-8 text-center text-gray-500">
                        No purchase entries found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {visiblePurchases.length > itemsPerPage && (
              <div className="px-4 py-3 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-gray-500">
                  Showing <span className="font-bold text-gray-800">{(purchasePage - 1) * itemsPerPage + 1}</span> to{" "}
                  <span className="font-bold text-gray-800">{Math.min(purchasePage * itemsPerPage, visiblePurchases.length)}</span> of{" "}
                  <span className="font-bold text-gray-800">{visiblePurchases.length}</span> entries
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPurchasePage((p) => Math.max(1, p - 1))}
                    disabled={purchasePage === 1}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-bold text-gray-600 px-2">
                    Page {purchasePage} of {Math.ceil(visiblePurchases.length / itemsPerPage) || 1}
                  </span>
                  <button
                    onClick={() => setPurchasePage((p) => Math.min(Math.ceil(visiblePurchases.length / itemsPerPage) || 1, p + 1))}
                    disabled={purchasePage >= Math.ceil(visiblePurchases.length / itemsPerPage)}
                    className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "invoices" && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl sm:rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Invoices</h2>
              <button
                onClick={() => setIsInvoiceExportModalOpen(true)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-slate-800 transition-all"
              >
                <Download className="w-4 h-4" /> Export
              </button>
            </div>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pl-6">
                      Bill No.
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Supplier
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Items
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      VAT
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Discount
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                      Grand Total
                    </th>
                    {isAdmin && (
                      <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoiceEntries.map(([billNumber, items]) => {
                    const subtotal = items.reduce((sum, l) => sum + (l.totalCost || 0), 0);
                    const vatTotal = items.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
                    const discountTotal = items.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
                    const finalTotal = Math.max(0, subtotal + vatTotal - discountTotal);
                    const first = items[0];
                    return (
                      <tr
                        key={billNumber}
                        onClick={() => setSelectedInvoiceBillNumber(billNumber)}
                        className="hover:bg-gray-50/50 transition-colors cursor-pointer"
                      >
                        <td className="p-4 pl-6 font-bold text-indigo-600">
                          {billNumber}
                        </td>
                        <td className="p-4 font-medium text-gray-900 whitespace-nowrap">
                          {new NepaliDate(new Date(first.purchaseDate)).format("YYYY-MM-DD")}
                        </td>
                        <td className="p-4 font-medium text-gray-500">
                          {first.supplier || "-"}
                        </td>
                        <td className="p-4 font-medium text-gray-500">
                          {items.length}
                        </td>
                        <td className="p-4 font-medium text-gray-500">
                          {vatTotal > 0 ? `Rs. ${vatTotal.toFixed(2)}` : "-"}
                        </td>
                        <td className="p-4 font-medium text-rose-600">
                          {discountTotal > 0 ? `- Rs. ${discountTotal.toFixed(2)}` : "-"}
                        </td>
                        <td className="p-4 pr-6 font-bold text-emerald-600">
                          Rs. {finalTotal.toFixed(2)}
                        </td>
                        {isAdmin && (
                          <td className="p-4 pr-6">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStartEditInvoice(billNumber);
                                }}
                                className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                                title="Edit invoice"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setBillNumberToDelete(billNumber);
                                }}
                                className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Delete invoice"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {invoiceEntries.length === 0 && (
                    <tr>
                      <td colSpan={isAdmin ? 8 : 7} className="p-8 text-center text-gray-500">
                        No invoices found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden divide-y divide-gray-100">
              {invoiceEntries.map(([billNumber, items]) => {
                const subtotal = items.reduce((sum, l) => sum + (l.totalCost || 0), 0);
                const vatTotal = items.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
                const discountTotal = items.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
                const finalTotal = Math.max(0, subtotal + vatTotal - discountTotal);
                const first = items[0];
                return (
                  <div
                    key={billNumber}
                    onClick={() => setSelectedInvoiceBillNumber(billNumber)}
                    className="p-4 cursor-pointer hover:bg-gray-50/50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-indigo-600">{billNumber}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-gray-500">
                          <span>{new NepaliDate(new Date(first.purchaseDate)).format("YYYY-MM-DD")}</span>
                          <span>&middot;</span>
                          <span>{first.supplier || "-"}</span>
                          <span>&middot;</span>
                          <span>{items.length} items</span>
                        </div>
                      </div>
                      <span className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">
                        Rs. {finalTotal.toFixed(2)}
                      </span>
                    </div>
                    {isAdmin && (
                      <div className="mt-2 flex justify-end gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartEditInvoice(billNumber);
                          }}
                          className="p-2 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Edit invoice"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setBillNumberToDelete(billNumber);
                          }}
                          className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Delete invoice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {invoiceEntries.length === 0 && (
                <div className="p-8 text-center text-sm font-medium text-gray-500">
                  No invoices found
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "unused" && (
        <div className="space-y-6">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-800 font-medium">
            Items with stock that haven't had an "Items Out" entry in the
            last {UNUSED_DAYS_THRESHOLD} days are listed automatically. They
            disappear from this list as soon as they're used in an Items Out
            entry.
          </div>

          {isAdmin && (
            <div className="flex justify-end">
              <button
                onClick={() => setIsAddingUnused(true)}
                className="px-6 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold transition-all shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2"
              >
                <Plus className="w-5 h-5" /> Add Unused Item
              </button>
            </div>
          )}

          <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-6 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">
                Unused Items
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pl-6">
                      Product
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Stock
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Reason
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                      Note
                    </th>
                    {isAdmin && (
                      <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {autoUnusedProducts.map((p) => {
                    const lastOutDate = getLastOutDate(p.name);
                    return (
                      <tr key={`auto-${p.id}`} className="hover:bg-gray-50/50 transition-colors">
                        <td className="p-4 pl-6 font-medium text-gray-900">{p.name}</td>
                        <td className="p-4 font-medium text-gray-500">{p.currentStock} {p.unit}</td>
                        <td className="p-4 text-sm text-gray-500">
                          {lastOutDate
                            ? `Not used since ${new NepaliDate(new Date(lastOutDate)).format("YYYY-MM-DD")}`
                            : "Never used"}
                        </td>
                        <td className="p-4 pr-6 text-gray-400 text-sm">-</td>
                        {isAdmin && <td className="p-4 pr-6"></td>}
                      </tr>
                    );
                  })}
                  {manualUnusedItems.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-4 pl-6 font-medium text-gray-900">{item.productName}</td>
                      <td className="p-4 font-medium text-gray-500">-</td>
                      <td className="p-4 text-sm text-gray-500">Manually added</td>
                      <td className="p-4 pr-6 text-gray-400 text-sm">{item.note || "-"}</td>
                      {isAdmin && (
                        <td className="p-4 pr-6">
                          <button
                            onClick={() => setUnusedToDelete(item)}
                            className="text-gray-400 hover:text-red-600 transition-colors"
                            title="Remove entry"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {autoUnusedProducts.length === 0 && manualUnusedItems.length === 0 && (
                    <tr>
                      <td colSpan={isAdmin ? 5 : 4} className="p-8 text-center text-gray-500">
                        No unused items found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "order" && (
        <div className="space-y-6">
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-800 font-medium">
            Reminder list for reordering. Normal items appear when their stock
            hits 0. Fast-moving items (3+ Items Out entries in the last 30
            days) appear as soon as stock drops to 2 or less.
          </div>

          <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-900">
                Purchase Order — Low Stock Items
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {(["All", ...STORE_CATEGORIES] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setOrderCategoryFilter(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      orderCategoryFilter === c
                        ? "bg-slate-900 text-white shadow"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/50">
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pl-6">
                      Product
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Category
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider">
                      Current Stock
                    </th>
                    <th className="p-4 font-bold text-sm text-gray-500 uppercase tracking-wider pr-6">
                      Movement
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {reorderProducts.map((p) => {
                    const fast = isFastMoving(p.name);
                    return (
                      <tr key={p.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="p-4 pl-6 font-medium text-gray-900">{p.name}</td>
                        <td className="p-4 font-medium text-gray-500">{p.category || "-"}</td>
                        <td className="p-4">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            p.currentStock <= 0
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-700"
                          }`}>
                            {p.currentStock} {p.unit}
                          </span>
                        </td>
                        <td className="p-4 pr-6">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            fast ? "bg-indigo-100 text-indigo-700" : "bg-gray-100 text-gray-600"
                          }`}>
                            {fast ? "FAST MOVING" : "NORMAL"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {reorderProducts.length === 0 && (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-gray-500">
                        Nothing needs reordering right now
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Product Modal */}
      <AnimatePresence>
        {isAddingProduct && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setIsAddingProduct(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Add New Product
              </h2>

              <form onSubmit={handleAddProduct} className="space-y-4 text-left">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newProduct.name}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, name: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. Notebook, Pen, etc."
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    required
                    value={newProduct.category}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, category: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. Stationery, Uniform"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Initial Stock
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={newProduct.currentStock}
                      onChange={(e) =>
                        setNewProduct({
                          ...newProduct,
                          currentStock: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-left text-gray-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      required
                      value={newProduct.unit}
                      onChange={(e) =>
                        setNewProduct({ ...newProduct, unit: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                      placeholder="e.g. pcs, boxes"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Selling Price (Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newProduct.price}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        price: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-left text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Book Page No <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={newProduct.bookPageNo}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, bookPageNo: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. 42"
                  />
                </div>

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 bg-emerald-500 text-white rounded-xl font-bold hover:bg-emerald-600 transition-all text-center">
                    Save Product
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Product Confirm Modal */}
      <AnimatePresence>
        {productToDelete && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-sm shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">
                Delete Product?
              </h3>
              <p className="text-gray-500 mb-8">
                This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setProductToDelete(null)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteProduct}
                  className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Log Entry Confirm Modal */}
      <AnimatePresence>
        {logToDelete && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-sm shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">
                Delete Entry?
              </h3>
              <p className="text-gray-500 mb-8">
                This will remove the log entry and reverse its stock adjustment. This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setLogToDelete(null)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteLog}
                  className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Invoice Confirmation Modal */}
      <AnimatePresence>
        {billNumberToDelete && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-sm shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">
                Delete Invoice {billNumberToDelete}?
              </h3>
              <p className="text-gray-500 mb-8">
                This will remove all line items on this invoice and reverse their stock adjustments. This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setBillNumberToDelete(null)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteInvoice}
                  className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Invoice Modal */}
      <AnimatePresence>
        {editingInvoiceBillNumber && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setEditingInvoiceBillNumber(null)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-2 font-sans tracking-tight">
                Edit Invoice
              </h2>
              <p className="text-sm text-gray-500 mb-6">
                Updates the invoice number and supplier for every item on this invoice.
              </p>

              <form onSubmit={handleUpdateInvoice} className="space-y-4 text-left">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Invoice / Bill Number
                  </label>
                  <input
                    type="text"
                    required
                    value={editInvoiceForm.billNumber}
                    onChange={(e) =>
                      setEditInvoiceForm({ ...editInvoiceForm, billNumber: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                    placeholder="e.g. INV-2026-0145"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Supplier
                  </label>
                  <input
                    type="text"
                    value={editInvoiceForm.supplier}
                    onChange={(e) =>
                      setEditInvoiceForm({ ...editInvoiceForm, supplier: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                    placeholder="Supplier name"
                  />
                </div>

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 bg-indigo-500 text-white rounded-xl font-bold hover:bg-indigo-600 transition-all text-center flex items-center justify-center gap-2">
                    <Pencil className="w-5 h-5" /> Save Changes
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Unused Item Modal */}
      <AnimatePresence>
        {isAddingUnused && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setIsAddingUnused(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Add Unused Item
              </h2>

              <form onSubmit={handleAddUnusedItem} className="space-y-4 text-left">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newUnusedItem.productName}
                    onChange={(e) =>
                      setNewUnusedItem({
                        ...newUnusedItem,
                        productName: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-medium"
                    placeholder="Enter product name..."
                    list="product-list-unused"
                  />
                  <datalist id="product-list-unused">
                    {products.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Note <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={newUnusedItem.note}
                    onChange={(e) =>
                      setNewUnusedItem({
                        ...newUnusedItem,
                        note: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-amber-500 outline-none font-medium"
                    placeholder="e.g. Damaged, out of season"
                  />
                </div>

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 bg-amber-500 text-white rounded-xl font-bold hover:bg-amber-600 transition-all text-center">
                    Save
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Unused Item Confirm Modal */}
      <AnimatePresence>
        {unusedToDelete && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-sm shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">
                Remove Entry?
              </h3>
              <p className="text-gray-500 mb-8">
                This will remove the manual unused item entry. This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setUnusedToDelete(null)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteUnusedItem}
                  className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all"
                >
                  Remove
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Transfer Stock Modal */}
      <AnimatePresence>
        {transferProduct && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setTransferProduct(null)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
                  <ArrowLeftRight className="w-5 h-5 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 font-sans tracking-tight">
                  Transfer Stock
                </h2>
              </div>

              <div className="bg-gray-50 rounded-xl p-4 mb-5 text-sm">
                <div className="font-bold text-gray-900">{transferProduct.name}</div>
                <div className="text-gray-500 mt-0.5">
                  From: <span className="font-bold text-gray-700">{transferProduct.category}</span>
                  &nbsp;·&nbsp;Available: <span className="font-bold text-gray-700">{transferProduct.currentStock} {transferProduct.unit}</span>
                </div>
              </div>

              <form onSubmit={handleTransfer} className="space-y-4 text-left">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Destination Product
                  </label>
                  <select
                    required
                    value={transferForm.destProductId}
                    onChange={(e) => setTransferForm({ ...transferForm, destProductId: e.target.value })}
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                  >
                    <option value="">Select destination product…</option>
                    {products
                      .filter((p) => p.id !== transferProduct.id)
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Quantity to Transfer
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={transferProduct.currentStock}
                    required
                    value={transferForm.quantity || ""}
                    onChange={(e) => setTransferForm({ ...transferForm, quantity: Number(e.target.value) })}
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-gray-900"
                  />
                  <p className="text-xs text-gray-400 mt-1">Max: {transferProduct.currentStock} {transferProduct.unit}</p>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Remarks <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Reason for transfer…"
                    value={transferForm.remarks}
                    onChange={(e) => setTransferForm({ ...transferForm, remarks: e.target.value })}
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-gray-900"
                  />
                </div>

                {transferForm.quantity > 0 && transferForm.destProductId && (() => {
                  const dest = products.find((p) => p.id === transferForm.destProductId);
                  if (!dest) return null;
                  return (
                    <div className="bg-emerald-50 p-4 rounded-xl text-sm space-y-1">
                      <div className="flex justify-between text-gray-600">
                        <span>{transferProduct.name} ({transferProduct.category}) after:</span>
                        <span className={`font-bold ${transferProduct.currentStock - transferForm.quantity < 0 ? "text-rose-600" : "text-gray-900"}`}>
                          {transferProduct.currentStock - transferForm.quantity} {transferProduct.unit}
                        </span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>{dest.name} ({dest.category}) after:</span>
                        <span className="font-bold text-emerald-700">
                          {dest.currentStock + transferForm.quantity} {dest.unit}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <button
                  type="submit"
                  disabled={
                    !transferForm.destProductId ||
                    transferForm.quantity <= 0 ||
                    transferForm.quantity > transferProduct.currentStock ||
                    !transferForm.remarks.trim()
                  }
                  className="w-full pt-2"
                >
                  <div className="w-full py-4 bg-emerald-500 text-white rounded-xl font-bold hover:bg-emerald-600 transition-all text-center flex items-center justify-center gap-2 disabled:opacity-50">
                    <ArrowLeftRight className="w-5 h-5" /> Transfer Stock
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Product Modal */}
      <AnimatePresence>
        {editingProduct && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setEditingProduct(null)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Edit Product
              </h2>

              <form onSubmit={handleUpdateProduct} className="space-y-4 text-left">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editProductForm.name}
                    onChange={(e) =>
                      setEditProductForm({ ...editProductForm, name: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. Notebook, Pen, etc."
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    required
                    value={editProductForm.category}
                    onChange={(e) =>
                      setEditProductForm({ ...editProductForm, category: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. Stationery, Uniform"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      required
                      value={editProductForm.unit}
                      onChange={(e) =>
                        setEditProductForm({ ...editProductForm, unit: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                      placeholder="e.g. pcs, boxes"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Selling Price (Rs.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={editProductForm.price}
                      onChange={(e) =>
                        setEditProductForm({
                          ...editProductForm,
                          price: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-left text-gray-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Book Page No <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={editProductForm.bookPageNo}
                    onChange={(e) =>
                      setEditProductForm({ ...editProductForm, bookPageNo: e.target.value })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
                    placeholder="e.g. 42"
                  />
                </div>

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 bg-emerald-500 text-white rounded-xl font-bold hover:bg-emerald-600 transition-all text-center flex items-center justify-center gap-2">
                    <Pencil className="w-5 h-5" /> Save Changes
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Log Entry Modal */}
      <AnimatePresence>
        {isAddingLog && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                onClick={() => setIsAddingLog(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                New {isAddingLog === "in" ? "Items In" : "Items Out"} Entry
              </h2>

              <form
                onSubmit={handleAddLog}
                className="space-y-4 text-left"
              >
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Entry Category
                  </label>
                  <select
                    required
                    value={newLog.category}
                    onChange={(e) =>
                      setNewLog({
                        ...newLog,
                        category: e.target.value as StoreCategory,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium cursor-pointer"
                  >
                    {STORE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-700">
                    Items
                  </label>
                  <div className="space-y-3 max-h-[38vh] overflow-y-auto pr-1 -mr-1">
                  {newLog.items.map((item, index) => {
                    const matched = products.find(
                      (p) =>
                        p.name.toLowerCase() === item.productName.toLowerCase() &&
                        p.category === newLog.category
                    );
                    return (
                      <div key={index} className="bg-gray-50 rounded-xl p-3 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            required
                            value={item.productName}
                            onChange={(e) => updateLogItemRow(index, { productName: e.target.value })}
                            className="flex-1 px-3 py-2.5 bg-white border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm"
                            placeholder="Product name..."
                            list="product-list"
                          />
                          {newLog.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setNewLog((prev) => ({
                                  ...prev,
                                  items: prev.items.filter((_, i) => i !== index),
                                }))
                              }
                              className="text-gray-400 hover:text-rose-500 transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min={isAddingLog === "in" ? undefined : "1"}
                            required
                            value={item.quantity || ""}
                            onChange={(e) => updateLogItemRow(index, { quantity: Number(e.target.value) })}
                            className="w-full px-3 py-2.5 bg-white border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm text-gray-900"
                            placeholder={isAddingLog === "in" ? "Quantity (negative to adjust down)" : "Quantity"}
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.costPrice || ""}
                            onChange={(e) => updateLogItemRow(index, { costPrice: Number(e.target.value) })}
                            className="w-full px-3 py-2.5 bg-white border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm"
                            placeholder="Cost/unit (optional)"
                          />
                        </div>
                        {matched && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-gray-500">
                            <span>
                              Current Stock:{" "}
                              <strong className={matched.currentStock > 0 ? "text-emerald-600" : "text-rose-600"}>
                                {matched.currentStock} {matched.unit}
                              </strong>
                            </span>
                            {matched.bookPageNo && (
                              <span>
                                Book Page No: <strong className="text-gray-800">{matched.bookPageNo}</strong>
                              </span>
                            )}
                            {((isAddingLog === "out" && item.quantity > matched.currentStock) ||
                              (isAddingLog === "in" && matched.currentStock + item.quantity < 0)) && (
                              <span className="text-rose-600 font-bold">Not enough stock!</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                  <datalist id="product-list">
                    {products
                      .filter((p) => p.category === newLog.category)
                      .map((p) => (
                        <option key={p.id} value={p.name} />
                      ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={() =>
                      setNewLog((prev) => ({
                        ...prev,
                        items: [...prev.items, { productName: "", quantity: 0, costPrice: 0 }],
                      }))
                    }
                    className="w-full py-2.5 border-2 border-dashed border-indigo-200 text-indigo-500 rounded-xl text-sm font-bold hover:bg-indigo-50 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Add Another Item
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Entry Date
                  </label>
                  <NepaliDatePicker
                    value={newLog.purchaseDate}
                    onChange={(d) => setNewLog({ ...newLog, purchaseDate: d })}
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    {isAddingLog === "in" ? "Returned By" : "Ordered By"} <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={newLog.supplier}
                    onChange={(e) =>
                      setNewLog({
                        ...newLog,
                        supplier: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                    placeholder={isAddingLog === "in" ? "e.g. John Doe" : "e.g. Class Teacher"}
                  />
                </div>

                {newLog.items.some((it) => it.quantity > 0 && it.costPrice > 0) && (
                  <div className="bg-indigo-50 p-4 rounded-xl flex justify-between items-center mt-2">
                    <span className="font-bold text-indigo-700 text-sm">
                      Total Amount:
                    </span>
                    <span className="font-bold text-indigo-700 text-xl">
                      Rs.
                      {newLog.items
                        .reduce((sum, it) => sum + it.quantity * (it.costPrice || 0), 0)
                        .toFixed(2)}
                    </span>
                  </div>
                )}

                <button type="submit" className="w-full pt-2">
                  <div className={`w-full py-4 text-white rounded-xl font-bold transition-all text-center flex items-center justify-center gap-2 ${
                    isAddingLog === "in" 
                      ? "bg-indigo-500 hover:bg-indigo-600" 
                      : "bg-rose-500 hover:bg-rose-600"
                  }`}>
                    <ShoppingCart className="w-5 h-5" /> Record {isAddingLog === "in" ? "Items In" : "Items Out"}
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Edit Log Entry Modal */}
      <AnimatePresence>
        {editingLog && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setEditingLog(null)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Edit {editingLog.type === "in" ? "Items In" : editingLog.type === "out" ? "Items Out" : "Purchase"} Entry
              </h2>

              <form
                onSubmit={handleUpdateLog}
                className="space-y-4 text-left"
              >
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Entry Category
                  </label>
                  <select
                    required
                    value={editLogForm.category}
                    onChange={(e) =>
                      setEditLogForm({
                        ...editLogForm,
                        category: e.target.value as StoreCategory,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium cursor-pointer"
                  >
                    {STORE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editLogForm.productName}
                    onChange={(e) =>
                      setEditLogForm({
                        ...editLogForm,
                        productName: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                    placeholder="Enter product name..."
                    list="edit-product-list"
                  />
                  <datalist id="edit-product-list">
                    {products.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>

                {editingLog.type === "purchase" && (
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Bill Number
                    </label>
                    <input
                      type="text"
                      value={editLogForm.billNumber}
                      onChange={(e) =>
                        setEditLogForm({ ...editLogForm, billNumber: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                      placeholder="e.g. INV-2026-0145"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      Editing this only changes this item's invoice. Edit other items on the same invoice separately if needed.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={editLogForm.quantity || ""}
                      onChange={(e) =>
                        setEditLogForm({
                          ...editLogForm,
                          quantity: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-left text-gray-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Cost Price (Rs./unit) <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editLogForm.costPrice || ""}
                      onChange={(e) =>
                        setEditLogForm({
                          ...editLogForm,
                          costPrice: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-left"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Entry Date
                  </label>
                  <NepaliDatePicker
                    value={editLogForm.purchaseDate}
                    onChange={(d) => setEditLogForm({ ...editLogForm, purchaseDate: d })}
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    {editingLog.type === "in" ? "Returned By" : "Ordered By"} <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={editLogForm.supplier}
                    onChange={(e) =>
                      setEditLogForm({
                        ...editLogForm,
                        supplier: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                    placeholder={editingLog.type === "in" ? "e.g. John Doe" : "e.g. Class Teacher"}
                  />
                </div>

                {editLogForm.quantity > 0 && editLogForm.costPrice !== undefined && editLogForm.costPrice > 0 && (
                  <div className="bg-indigo-50 p-4 rounded-xl space-y-2 mt-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-indigo-700 text-sm">
                        Subtotal:
                      </span>
                      <span className="font-bold text-indigo-700">
                        Rs. {(editLogForm.quantity * editLogForm.costPrice).toFixed(2)}
                      </span>
                    </div>
                    {editingLog.type === "purchase" && (
                      <div className="flex justify-between items-center gap-3">
                        <label className="font-bold text-indigo-700 text-sm">
                          Discounted Amount:
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-indigo-600">- Rs.</span>
                          <input
                            type="number"
                            min={0}
                            max={editLogForm.quantity * editLogForm.costPrice + (editingLog.vatAmount || 0)}
                            step="0.01"
                            value={editLogForm.discountAmount || ""}
                            onChange={(e) =>
                              setEditLogForm({
                                ...editLogForm,
                                discountAmount: Math.max(0, Number(e.target.value)),
                              })
                            }
                            placeholder="0.00"
                            className="w-28 px-3 py-1.5 bg-white border border-indigo-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-right text-indigo-900 text-sm"
                          />
                        </div>
                      </div>
                    )}
                    <div className="flex justify-between items-center pt-1.5 border-t border-indigo-200/70">
                      <span className="font-bold text-indigo-800 text-sm">
                        Final Amount:
                      </span>
                      <span className="font-bold text-indigo-700 text-xl">
                        Rs.{" "}
                        {Math.max(
                          0,
                          editLogForm.quantity * editLogForm.costPrice +
                            (editingLog.vatAmount || 0) -
                            (editingLog.type === "purchase" ? editLogForm.discountAmount || 0 : 0),
                        ).toFixed(2)}
                      </span>
                    </div>
                  </div>
                )}

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 text-white rounded-xl font-bold transition-all text-center flex items-center justify-center gap-2 bg-indigo-500 hover:bg-indigo-600">
                    <Pencil className="w-5 h-5" /> Update Entry
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Add Purchase Entry Modal */}
      <AnimatePresence>
        {isAddingPurchase && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-2xl shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                onClick={() => setIsAddingPurchase(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                New Purchase Entry
              </h2>

              <form onSubmit={handleAddPurchase} className="space-y-4 text-left">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Bill Number <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={newPurchase.billNumber}
                      onChange={(e) =>
                        setNewPurchase({ ...newPurchase, billNumber: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                      placeholder="e.g. INV-2026-0145"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      Leave blank or type "NA" if you don't have the invoice yet — a unique temporary number (NA1, NA2…) will be assigned. Edit it later from the invoice's entries.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Entry Category
                    </label>
                    <select
                      required
                      value={newPurchase.category}
                      onChange={(e) =>
                        setNewPurchase({
                          ...newPurchase,
                          category: e.target.value as StoreCategory,
                        })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium cursor-pointer"
                    >
                      {STORE_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Supplier
                    </label>
                    <input
                      type="text"
                      value={newPurchase.supplier}
                      onChange={(e) =>
                        setNewPurchase({ ...newPurchase, supplier: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                      placeholder="Select or type a new supplier..."
                      list="supplier-list"
                    />
                    <datalist id="supplier-list">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">
                      Entry Date
                    </label>
                    <NepaliDatePicker
                      value={newPurchase.purchaseDate}
                      onChange={(d) => setNewPurchase({ ...newPurchase, purchaseDate: d })}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block text-sm font-bold text-gray-700">
                    Items
                  </label>
                  {newPurchase.items.map((item, index) => {
                    const itemTotal = item.quantity * (item.costPrice || 0);
                    const itemVat = item.vatEnabled
                      ? itemTotal * (newPurchase.vatRate / 100)
                      : 0;
                    const itemCategory = item.category ?? newPurchase.category;
                    const matchedProduct = products.find(
                      (p) =>
                        p.name.trim().toLowerCase() === item.productName.trim().toLowerCase() &&
                        p.category === itemCategory,
                    );
                    return (
                      <div key={index} className="bg-gray-50 p-3 rounded-xl space-y-2">
                        <div className="flex gap-2 items-end">
                          <div className="flex-1">
                            <input
                              type="text"
                              required
                              value={item.productName}
                              onChange={(e) => {
                                const name = e.target.value;
                                // Auto-select the category once the typed/
                                // picked name exactly matches an existing
                                // product — but only when every product
                                // with that name shares one category, so we
                                // don't guess wrong for a name used in both
                                // Store and Canteen, for example.
                                const matches = products.filter(
                                  (p) =>
                                    p.name.trim().toLowerCase() ===
                                    name.trim().toLowerCase(),
                                );
                                const uniqueCategories = Array.from(
                                  new Set(matches.map((p) => p.category)),
                                );
                                const patch: Partial<PurchaseItemRow> = {
                                  productName: name,
                                };
                                if (uniqueCategories.length === 1) {
                                  patch.category = uniqueCategories[0] as StoreCategory;
                                }
                                updatePurchaseItemRow(index, patch);
                              }}
                              className="w-full px-3 py-2 bg-white border-none rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm"
                              placeholder="Product name"
                              list="product-list-purchase"
                            />
                          </div>
                          <div className="w-28">
                            <select
                              value={item.category ?? newPurchase.category}
                              onChange={(e) =>
                                updatePurchaseItemRow(index, { category: e.target.value as StoreCategory })
                              }
                              className="w-full px-2 py-2 bg-white border-none rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm cursor-pointer"
                              title="Category for this item"
                            >
                              {STORE_CATEGORIES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div className="w-20">
                            <input
                              type="number"
                              min="1"
                              required
                              value={item.quantity || ""}
                              onChange={(e) =>
                                updatePurchaseItemRow(index, { quantity: Number(e.target.value) })
                              }
                              className="w-full px-3 py-2 bg-white border-none rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm"
                              placeholder="Qty"
                            />
                          </div>
                          <div className="w-24">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.costPrice || ""}
                              onChange={(e) =>
                                updatePurchaseItemRow(index, { costPrice: Number(e.target.value) })
                              }
                              className="w-full px-3 py-2 bg-white border-none rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-sm"
                              placeholder="Rate"
                            />
                          </div>
                          <label className="flex items-center gap-1 px-2 py-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={!!item.vatEnabled}
                              onChange={(e) =>
                                updatePurchaseItemRow(index, { vatEnabled: e.target.checked })
                              }
                              className="w-4 h-4 rounded cursor-pointer accent-indigo-500"
                            />
                            <span className="text-xs font-bold text-gray-500">VAT</span>
                          </label>
                          {newPurchase.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removePurchaseItemRow(index)}
                              className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {matchedProduct && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-gray-500">
                            <span>
                              Current Stock:{" "}
                              <strong className={matchedProduct.currentStock > 0 ? "text-emerald-600" : "text-rose-600"}>
                                {matchedProduct.currentStock} {matchedProduct.unit}
                              </strong>
                            </span>
                            {matchedProduct.bookPageNo && (
                              <span>
                                Book Page No: <strong className="text-gray-800">{matchedProduct.bookPageNo}</strong>
                              </span>
                            )}
                          </div>
                        )}
                        {itemTotal > 0 && (
                          <div className="text-right text-xs font-bold text-indigo-600">
                            {item.vatEnabled
                              ? `Total incl. VAT (${newPurchase.vatRate}%): Rs. ${(itemTotal + itemVat).toFixed(2)}`
                              : `Total: Rs. ${itemTotal.toFixed(2)}`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <datalist id="product-list-purchase">
                    {products.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={addPurchaseItemRow}
                    className="text-sm font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>

                <div className="flex items-center gap-3 mt-2">
                  <label className="font-bold text-gray-700 text-sm">
                    VAT Rate (applied to items ticked above)
                  </label>
                  <div className="flex items-center gap-2 ml-auto">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={newPurchase.vatRate}
                      onChange={(e) =>
                        setNewPurchase({ ...newPurchase, vatRate: Number(e.target.value) })
                      }
                      className="w-20 px-3 py-2 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-right"
                    />
                    <span className="font-bold text-gray-500 text-sm">%</span>
                  </div>
                </div>

                {(() => {
                  const subtotal = newPurchase.items.reduce(
                    (sum, item) => sum + item.quantity * (item.costPrice || 0),
                    0,
                  );
                  const autoVatAmount = newPurchase.items.reduce((sum, item) => {
                    const itemTotal = item.quantity * (item.costPrice || 0);
                    return sum + (item.vatEnabled ? itemTotal * (newPurchase.vatRate / 100) : 0);
                  }, 0);
                  const manualVat = Math.max(0, newPurchase.manualVatAmount || 0);
                  const totalVat = autoVatAmount + manualVat;
                  const grossTotal = subtotal + totalVat;
                  const discount = Math.max(
                    0,
                    Math.min(newPurchase.discountAmount || 0, grossTotal),
                  );
                  const finalAmount = Math.max(0, grossTotal - discount);
                  return subtotal > 0 || (newPurchase.discountAmount || 0) > 0 ? (
                    <div className="bg-indigo-50 p-4 rounded-xl space-y-2 mt-2">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-indigo-700 text-sm">Subtotal:</span>
                        <span className="font-bold text-indigo-700">Rs. {subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center gap-3">
                        <label className="font-bold text-indigo-700 text-sm">
                          Discount:
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-indigo-600">- Rs.</span>
                          <input
                            type="number"
                            min={0}
                            max={grossTotal}
                            step="0.01"
                            value={newPurchase.discountAmount || ""}
                            onChange={(e) =>
                              setNewPurchase({
                                ...newPurchase,
                                discountAmount: Math.max(0, Number(e.target.value)),
                              })
                            }
                            placeholder="0.00"
                            className="w-28 px-3 py-1.5 bg-white border border-indigo-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-right text-indigo-900 text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex justify-between items-center gap-3">
                        <label className="font-bold text-indigo-700 text-sm">
                          VAT:
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-indigo-600">+ Rs.</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={newPurchase.manualVatAmount || ""}
                            onChange={(e) =>
                              setNewPurchase({
                                ...newPurchase,
                                manualVatAmount: Math.max(0, Number(e.target.value)),
                              })
                            }
                            placeholder="0.00"
                            className="w-28 px-3 py-1.5 bg-white border border-indigo-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-right text-indigo-900 text-sm"
                          />
                        </div>
                      </div>
                      {autoVatAmount > 0 && (
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-indigo-700 text-sm">
                            VAT from ticked items ({newPurchase.vatRate}%):
                          </span>
                          <span className="font-bold text-indigo-700">Rs. {autoVatAmount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center pt-2 border-t border-indigo-200/70">
                        <span className="font-bold text-indigo-800 text-sm">Final Amount:</span>
                        <span className="font-bold text-indigo-700 text-xl">
                          Rs. {finalAmount.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ) : null;
                })()}

                <button type="submit" className="w-full pt-2">
                  <div className="w-full py-4 bg-indigo-500 text-white rounded-xl font-bold hover:bg-indigo-600 transition-all text-center flex items-center justify-center gap-2">
                    <ShoppingCart className="w-5 h-5" /> Record Purchase Entry
                  </div>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Product Ledger Modal */}
      <AnimatePresence>
        {selectedProduct && (() => {
          // All entries for this specific product (name + category), sorted oldest→newest
          const ledgerEntries = logs
            .filter((l) => {
              const nameMatch = l.productName === selectedProduct.name;
              const catMatch =
                l.category === selectedProduct.category ||
                (l.type === "transfer" && l.toCategory === selectedProduct.category);
              return nameMatch && catMatch;
            })
            .sort((a, b) => new Date(a.purchaseDate).getTime() - new Date(b.purchaseDate).getTime());

          // Compute opening stock: currentStock minus all logged movements
          const totalDelta = ledgerEntries.reduce((sum, l) => {
            const isTransferIn = l.type === "transfer" && l.toCategory === selectedProduct.category;
            const isTransferOut = l.type === "transfer" && l.category === selectedProduct.category;
            if (l.type === "in" || l.type === "purchase" || isTransferIn) return sum + l.quantity;
            if (l.type === "out" || isTransferOut) return sum - l.quantity;
            return sum;
          }, 0);
          const openingStock = selectedProduct.currentStock - totalDelta;

          // Editing opening stock adjusts currentStock by the difference,
          // since opening stock is derived (currentStock − all movements)
          const handleSaveOpeningStock = async () => {
            if (!isAdmin || editingOpeningStock === null) return;
            const newOpening = Number(editingOpeningStock);
            if (isNaN(newOpening) || newOpening < 0) {
              alert("Opening stock must be a number of 0 or more.");
              return;
            }
            const diff = newOpening - openingStock;
            if (diff !== 0) {
              const newCurrent = selectedProduct.currentStock + diff;
              if (newCurrent < 0) {
                alert(`Cannot set opening stock to ${newOpening} — current stock would become ${newCurrent}. Stock cannot go negative.`);
                return;
              }
              try {
                await updateDoc(doc(db, "store_products", selectedProduct.id), {
                  currentStock: increment(diff),
                });
                setSelectedProduct({ ...selectedProduct, currentStock: newCurrent });
              } catch (error) {
                handleFirestoreError(error, OperationType.UPDATE, "store_products");
                return;
              }
            }
            setEditingOpeningStock(null);
          };

          // Build running balance starting from opening stock
          let running = openingStock;
          const ledgerRows = ledgerEntries.map((l) => {
            const isTransferIn = l.type === "transfer" && l.toCategory === selectedProduct.category;
            const isTransferOut = l.type === "transfer" && l.category === selectedProduct.category;
            let delta = 0;
            if (l.type === "in" || l.type === "purchase" || isTransferIn) delta = l.quantity;
            else if (l.type === "out" || isTransferOut) delta = -l.quantity;
            running += delta;
            return { ...l, delta, balance: running };
          });

          // Date range filter for export
          const filteredForExport = ledgerRows.filter((r) => {
            const d = new Date(r.purchaseDate).getTime();
            const from = ledgerDateFrom ? new Date(ledgerDateFrom).getTime() : -Infinity;
            const to = ledgerDateTo ? new Date(ledgerDateTo + "T23:59:59").getTime() : Infinity;
            return d >= from && d <= to;
          });

          const handleLedgerExport = async () => {
            const XLSX = await import("xlsx");
            const openingRow = { Date: "—", Type: "OPENING STOCK", Qty: "", Balance: openingStock, Remarks: "", "Recorded By": "" };
            const dataRows = filteredForExport.map((r) => ({
              Date: new NepaliDate(new Date(r.purchaseDate)).format("YYYY-MM-DD"),
              Type: r.type.toUpperCase() + (r.type === "transfer" ? (r.toCategory === selectedProduct.category ? " IN" : " OUT") : ""),
              Qty: r.delta > 0 ? `+${r.delta}` : String(r.delta),
              Balance: r.balance,
              Remarks: r.supplier || "",
              "Recorded By": r.recordedBy,
            }));
            const ws = XLSX.utils.json_to_sheet([openingRow, ...dataRows]);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Ledger");
            XLSX.writeFile(wb, `${selectedProduct.name}_ledger.xlsx`);
          };

          const typeBadge = (row: typeof ledgerRows[0]) => {
            if (row.type === "transfer") {
              return row.toCategory === selectedProduct.category
                ? <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">TRANSFER IN</span>
                : <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-700">TRANSFER OUT</span>;
            }
            if (row.type === "purchase") return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">PURCHASE</span>;
            if (row.type === "in") return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">IN</span>;
            return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700">OUT</span>;
          };

          return (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-3xl shadow-2xl relative max-h-[92vh] flex flex-col"
              >
                <button
                  onClick={() => { setSelectedProduct(null); setEditingOpeningStock(null); }}
                  className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>

                <div className="flex items-start gap-4 mb-5 shrink-0">
                  <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600 shrink-0">
                    <Package className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900 font-sans tracking-tight">{selectedProduct.name}</h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm mt-1 text-gray-500 font-medium">
                      <span>{selectedProduct.category || "Uncategorized"}</span>
                      <span>•</span>
                      <span>Current Stock: <strong className="text-gray-900">{selectedProduct.currentStock} {selectedProduct.unit}</strong></span>
                      <span>•</span>
                      <span>Price: <strong className="text-gray-900">Rs. {selectedProduct.price || 0}</strong></span>
                      {selectedProduct.bookPageNo && (
                        <>
                          <span>•</span>
                          <span>Book Page No: <strong className="text-gray-900">{selectedProduct.bookPageNo}</strong></span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Export controls */}
                <div className="flex flex-wrap items-end gap-3 mb-4 shrink-0">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">From</label>
                    <input
                      type="date"
                      value={ledgerDateFrom}
                      onChange={(e) => setLedgerDateFrom(e.target.value)}
                      className="px-3 py-2 bg-gray-50 rounded-xl text-sm border-none outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">To</label>
                    <input
                      type="date"
                      value={ledgerDateTo}
                      onChange={(e) => setLedgerDateTo(e.target.value)}
                      className="px-3 py-2 bg-gray-50 rounded-xl text-sm border-none outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <button
                    onClick={handleLedgerExport}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white rounded-xl text-sm font-bold hover:bg-emerald-600 transition-colors"
                  >
                    <Download className="w-4 h-4" /> Export XLSX
                  </button>
                </div>

                <h3 className="font-bold text-base mb-3 text-gray-900 shrink-0">
                  Stock Ledger <span className="text-gray-400 font-normal text-sm">({ledgerRows.length} entries)</span>
                </h3>

                <div className="border border-gray-100 rounded-2xl overflow-hidden bg-gray-50/50 overflow-y-auto flex-1">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-white border-b border-gray-100">
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider pl-4">Date</th>
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider">Type</th>
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider text-right">Qty</th>
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider text-right">Balance</th>
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider hidden sm:table-cell">Remarks</th>
                        <th className="p-3 font-bold text-gray-500 uppercase tracking-wider hidden md:table-cell">By</th>
                        {isAdmin && (
                          <th className="p-3 font-bold text-gray-500 uppercase tracking-wider text-right pr-4">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {/* Opening stock row */}
                      <tr className="bg-amber-50/60">
                        <td className="p-3 pl-4 text-gray-400 text-xs font-medium">—</td>
                        <td className="p-3">
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700">OPENING STOCK</span>
                        </td>
                        <td className="p-3 text-right text-gray-400">—</td>
                        <td className="p-3 font-bold text-right text-gray-900">
                          {editingOpeningStock !== null ? (
                            <span className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                autoFocus
                                value={editingOpeningStock}
                                onChange={(e) => setEditingOpeningStock(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleSaveOpeningStock();
                                  if (e.key === "Escape") setEditingOpeningStock(null);
                                }}
                                className="w-20 px-2 py-1 bg-white border border-amber-300 rounded-lg text-right text-sm font-bold outline-none focus:ring-2 focus:ring-amber-400"
                              />
                              <button
                                onClick={handleSaveOpeningStock}
                                className="px-2 py-1 bg-emerald-500 text-white rounded-lg text-xs font-bold hover:bg-emerald-600"
                              >
                                Save
                              </button>
                              <button
                                onClick={() => setEditingOpeningStock(null)}
                                className="px-2 py-1 bg-gray-200 text-gray-600 rounded-lg text-xs font-bold hover:bg-gray-300"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-2">
                              {openingStock}
                              {isAdmin && (
                                <button
                                  onClick={() => setEditingOpeningStock(String(openingStock))}
                                  className="text-amber-600 hover:text-amber-800 transition-colors"
                                  title="Edit opening stock"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-gray-400 hidden sm:table-cell">—</td>
                        <td className="p-3 text-gray-400 hidden md:table-cell">—</td>
                        {isAdmin && <td className="p-3 pr-4">&nbsp;</td>}
                      </tr>
                      {ledgerRows.length === 0 && (
                        <tr>
                          <td colSpan={isAdmin ? 7 : 6} className="p-6 text-center text-gray-500">No movement history</td>
                        </tr>
                      )}
                      {ledgerRows.map((row) => (
                        <tr key={row.id} className="hover:bg-white transition-colors">
                          <td className="p-3 pl-4 text-gray-900 font-medium whitespace-nowrap">
                            {new NepaliDate(new Date(row.purchaseDate)).format("YYYY-MM-DD")}
                          </td>
                          <td className="p-3">{typeBadge(row)}</td>
                          <td className={`p-3 font-bold text-right ${row.delta > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                            {row.delta > 0 ? `+${row.delta}` : row.delta}
                          </td>
                          <td className="p-3 font-bold text-right text-gray-900">{row.balance}</td>
                          <td className="p-3 text-gray-500 hidden sm:table-cell">{row.supplier || "—"}</td>
                          <td className="p-3 text-gray-500 hidden md:table-cell">{row.recordedBy}</td>
                          {isAdmin && (
                            <td className="p-3 pr-4 text-right">
                              <button
                                onClick={() => setLogToDelete(row)}
                                className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Delete entry"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Export Modal */}
      <AnimatePresence>
        {isExportModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Export Products
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Select Date Range
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={exportDateFrom}
                      onChange={(e) => setExportDateFrom(e.target.value)}
                      className="w-1/2 px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                    />
                    <input
                      type="date"
                      value={exportDateTo}
                      onChange={(e) => setExportDateTo(e.target.value)}
                      className="w-1/2 px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Select Category
                  </label>
                  <select
                    value={exportCategory}
                    onChange={(e) => setExportCategory(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                  >
                    <option value="All">All Categories</option>
                    {STORE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleExport}
                  className="w-full py-4 text-white rounded-xl font-bold transition-all text-center flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600"
                >
                  <Download className="w-5 h-5" /> Download XLSX
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Invoice Export Modal */}
      <AnimatePresence>
        {isInvoiceExportModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-md shadow-2xl relative"
            >
              <button
                onClick={() => {
                  setIsInvoiceExportModalOpen(false);
                  setInvoiceExportBillNumber("All");
                }}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-6 font-sans tracking-tight">
                Export Invoices
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Select Date Range
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={invoiceExportDateFrom}
                      onChange={(e) => setInvoiceExportDateFrom(e.target.value)}
                      className="w-1/2 px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                    />
                    <input
                      type="date"
                      value={invoiceExportDateTo}
                      onChange={(e) => setInvoiceExportDateTo(e.target.value)}
                      className="w-1/2 px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">
                    Invoice Number <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <select
                    value={invoiceExportBillNumber}
                    onChange={(e) => setInvoiceExportBillNumber(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium cursor-pointer"
                  >
                    <option value="All">All Invoices (Summary)</option>
                    {Array.from(
                      new Set(
                        logs
                          .filter(
                            (log) =>
                              log.type === "purchase" &&
                              log.billNumber &&
                              new Date(log.purchaseDate) >= new Date(invoiceExportDateFrom) &&
                              new Date(log.purchaseDate) <= new Date(invoiceExportDateTo + "T23:59:59")
                          )
                          .map((log) => log.billNumber as string)
                      )
                    ).map((billNumber) => (
                      <option key={billNumber} value={billNumber}>
                        {billNumber}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleExportInvoices}
                  className="w-full py-4 text-white rounded-xl font-bold transition-all text-center flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800"
                >
                  <Download className="w-5 h-5" /> Download XLSX
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Invoice Detail Modal */}
      <AnimatePresence>
        {selectedInvoiceBillNumber && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 w-full max-w-2xl shadow-2xl relative max-h-[85vh] overflow-y-auto"
            >
              <button
                onClick={() => setSelectedInvoiceBillNumber(null)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <h2 className="text-2xl font-bold text-gray-900 mb-1 font-sans tracking-tight">
                Invoice {selectedInvoiceBillNumber}
              </h2>

              {(() => {
                const items = logs.filter(
                  (l) => l.type === "purchase" && l.billNumber === selectedInvoiceBillNumber
                );
                if (items.length === 0) return null;
                const first = items[0];
                const subtotal = items.reduce((sum, l) => sum + (l.totalCost || 0), 0);
                const vatTotal = items.reduce((sum, l) => sum + (l.vatAmount || 0), 0);
                const discountTotal = items.reduce((sum, l) => sum + (l.discountAmount || 0), 0);
                const finalTotal = Math.max(0, subtotal + vatTotal - discountTotal);
                return (
                  <>
                    <p className="text-gray-500 font-medium mb-6">
                      {new NepaliDate(new Date(first.purchaseDate)).format("YYYY-MM-DD")} &middot; {first.supplier || "No supplier"} &middot; Recorded by {first.recordedBy}
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-gray-50/50">
                            <th className="p-3 font-bold text-sm text-gray-500 uppercase tracking-wider">Product</th>
                            <th className="p-3 font-bold text-sm text-gray-500 uppercase tracking-wider">Qty</th>
                            <th className="p-3 font-bold text-sm text-gray-500 uppercase tracking-wider">Rate</th>
                            <th className="p-3 font-bold text-sm text-gray-500 uppercase tracking-wider">Total</th>
                            <th className="p-3 font-bold text-sm text-gray-500 uppercase tracking-wider">VAT</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {items.map((item) => (
                            <tr key={item.id}>
                              <td className="p-3 font-medium text-gray-900">{item.productName}</td>
                              <td className="p-3 text-gray-500">{item.quantity}</td>
                              <td className="p-3 text-gray-500">{item.costPrice ? `Rs. ${item.costPrice}` : "-"}</td>
                              <td className="p-3 font-bold text-emerald-600">{item.totalCost ? `Rs. ${item.totalCost}` : "-"}</td>
                              <td className="p-3 text-gray-500">{item.vatAmount ? `Rs. ${item.vatAmount.toFixed(2)}` : "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-6 space-y-1 text-right">
                      <p className="text-gray-500 font-medium">Subtotal: Rs. {subtotal.toFixed(2)}</p>
                      {vatTotal > 0 && (
                        <p className="text-gray-500 font-medium">VAT: Rs. {vatTotal.toFixed(2)}</p>
                      )}
                      {discountTotal > 0 && (
                        <p className="text-rose-600 font-medium">Discount: - Rs. {discountTotal.toFixed(2)}</p>
                      )}
                      <p className="text-gray-900 font-bold text-lg">
                        Final Amount: Rs. {finalTotal.toFixed(2)}
                      </p>
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
