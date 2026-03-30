let editingPartId = null;
let isAISearchRunning = false;

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatPrice(value) {
    const amount = Number(value);

    if (!Number.isFinite(amount)) {
        return escapeHtml(value);
    }

    return amount.toLocaleString("en-US", {
        style: "currency",
        currency: "USD"
    });
}

function renderInventoryCard(item) {
    return `
        <div style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
            <strong>${escapeHtml(item.part_name)}</strong><br>
            Category: ${escapeHtml(item.category)}<br>
            Vehicle: ${escapeHtml(item.brand)} ${escapeHtml(item.model)} ${escapeHtml(item.year)}<br>
            Price: ${formatPrice(item.price)}<br>
            Stock: ${escapeHtml(item.stock_quantity)}
        </div>
    `;
}

function buildAIParsedSummary(parsedQuery) {
    if (!parsedQuery || typeof parsedQuery !== "object") {
        return "";
    }

    const fields = [
        parsedQuery.brand ? `Brand: ${escapeHtml(parsedQuery.brand)}` : "",
        parsedQuery.model ? `Model: ${escapeHtml(parsedQuery.model)}` : "",
        parsedQuery.year ? `Year: ${escapeHtml(parsedQuery.year)}` : "",
        parsedQuery.damage ? `Damage: ${escapeHtml(parsedQuery.damage)}` : "",
        parsedQuery.part_name ? `Part: ${escapeHtml(parsedQuery.part_name)}` : ""
    ].filter(Boolean);

    if (fields.length === 0) {
        return `
            <div style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
                <strong>AI interpretation:</strong><br>
                No specific filters were extracted, so broader inventory matches are shown.
            </div>
        `;
    }

    return `
        <div style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
            <strong>AI interpretation:</strong><br>
            ${fields.join(" | ")}
        </div>
    `;
}

function renderAILoadingState() {
    return `
        <div class="loading-state">
            <div class="loading-spinner" aria-hidden="true"></div>
            <div>
                <div class="loading-title">AI is analyzing your request</div>
                <div class="loading-copy">Matching your description with brand, model, year, and likely parts.</div>
            </div>
        </div>
    `;
}

function buildAISearchFallbackExamples(parsedQuery) {
    const vehicleBits = [
        parsedQuery?.brand || "",
        parsedQuery?.model || "",
        parsedQuery?.year || ""
    ].filter(Boolean);
    const vehicleLabel = vehicleBits.join(" ").trim();

    return ["front bumper", "headlight", "radiator"]
        .map(example => [example, vehicleLabel].filter(Boolean).join(" ").trim());
}

function renderAINoResultsState(parsedQuery, searchAdvice) {
    const tips = Array.isArray(searchAdvice?.tips) ? searchAdvice.tips : [];
    const examples = Array.isArray(searchAdvice?.examples) && searchAdvice.examples.length > 0
        ? searchAdvice.examples
        : buildAISearchFallbackExamples(parsedQuery);

    const tipsHtml = tips.length > 0
        ? `
            <div class="empty-state-section">
                <div class="empty-state-label">Try this next</div>
                <ul class="empty-state-list">
                    ${tips.map(tip => `<li>${escapeHtml(tip)}</li>`).join("")}
                </ul>
            </div>
        `
        : "";

    const examplesHtml = examples.length > 0
        ? `
            <div class="empty-state-section">
                <div class="empty-state-label">Example searches</div>
                <div class="suggestion-chip-group">
                    ${examples.map(example => `
                        <button
                            type="button"
                            class="suggestion-chip"
                            data-ai-query="${escapeHtml(example)}"
                        >
                            ${escapeHtml(example)}
                        </button>
                    `).join("")}
                </div>
            </div>
        `
        : "";

    return `
        <div class="empty-state">
            <div class="empty-state-title">No matching parts found</div>
            <div class="empty-state-copy">
                Try a broader search or click one of the suggestions below to run a refined query.
            </div>
            ${tipsHtml}
            ${examplesHtml}
        </div>
    `;
}

function bindAISuggestionButtons(container) {
    if (!container) {
        return;
    }

    container.querySelectorAll("[data-ai-query]").forEach(button => {
        button.addEventListener("click", () => {
            const query = button.dataset.aiQuery;
            const aiSearchInput = document.getElementById("aiSearchInput");

            if (!query || !aiSearchInput) {
                return;
            }

            aiSearchInput.value = query;
            runAISearch();
        });
    });
}

function setAISearchLoadingState(isLoading) {
    const resultsBox = document.getElementById("aiSearchResults");
    const searchButton = document.getElementById("aiSearchButton");

    if (!resultsBox || !searchButton) {
        return;
    }

    isAISearchRunning = isLoading;
    searchButton.disabled = isLoading;
    searchButton.textContent = isLoading ? "Analyzing..." : "Run AI Search";
    resultsBox.classList.toggle("is-loading", isLoading);

    if (isLoading) {
        resultsBox.innerHTML = renderAILoadingState();
    }
}

function searchParts() {
    const query = document.getElementById("searchInput").value.trim();
    const resultsBox = document.getElementById("searchResults");

    if (!query) 
    {
        resultsBox.innerHTML = "Please enter a search query.";
        return;
    }

    fetch("/search", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ query: query })
    })
    .then(response => response.json())
    .then(data => {
        if (data.length === 0) {
            resultsBox.innerHTML = "No parts found.";
            return;
        }

        resultsBox.innerHTML = data.map(item => `
            <div style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
                <strong>${item.part_name}</strong><br>
                Category: ${item.category}<br>
                Vehicle: ${item.brand} ${item.model} ${item.year}<br>
                Price: $${item.price}<br>
                Stock: ${item.stock_quantity}
            </div>
        `).join("");
    })
    .catch(error => {
        console.error(error);
        resultsBox.innerHTML = "Error while searching.";
    });
}

function getRecommendations() {
    const car = document.getElementById("carInput").value.trim();
    const damage = document.getElementById("damageType").value;
    const resultsBox = document.getElementById("recommendResults");

    if (!car || !damage) {
        resultsBox.innerHTML = "Please enter a vehicle and select damage type.";
        return;
    }

    fetch("/recommend", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            car: car,
            damage: damage
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.length === 0) {
            resultsBox.innerHTML = "No recommendations found.";
            return;
        }

        resultsBox.innerHTML = data.map(item => `
            <div style="margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.08);">
                <strong>${item.name}</strong><br>
                Price: $${item.price}
            </div>
        `).join("");
    })
    .catch(error => {
        console.error(error);
        resultsBox.innerHTML = "Error while getting recommendations.";
    });
}

function runAISearch() {
    if (isAISearchRunning) {
        return;
    }

    const query = document.getElementById("aiSearchInput").value.trim();
    const resultsBox = document.getElementById("aiSearchResults");

    if (!query) {
        resultsBox.innerHTML = "Please describe the part or damage you want to search for.";
        return;
    }

    setAISearchLoadingState(true);

    fetch("/ai-search", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ query: query })
    })
    .then(async response => {
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "AI search failed.");
        }

        return data;
    })
    .then(data => {
        const summaryHtml = buildAIParsedSummary(data.parsed_query);

        if (!Array.isArray(data.results) || data.results.length === 0) {
            resultsBox.innerHTML = `
                ${summaryHtml}
                ${renderAINoResultsState(data.parsed_query, data.search_advice)}
            `;
            bindAISuggestionButtons(resultsBox);
            return;
        }

        resultsBox.innerHTML = `
            ${summaryHtml}
            ${data.results.map(renderInventoryCard).join("")}
        `;
    })
    .catch(error => {
        console.error(error);
        resultsBox.innerHTML = `Error while running AI search: ${escapeHtml(error.message)}`;
    })
    .finally(() => {
        setAISearchLoadingState(false);
    });
}

function initializeAISearchForm() {
    const aiSearchForm = document.getElementById("aiSearchForm");

    if (!aiSearchForm) {
        return;
    }

    aiSearchForm.addEventListener("submit", event => {
        event.preventDefault();
        runAISearch();
    });
}

function addPart() {
    const part_name = document.getElementById("partName").value.trim();
    const category = document.getElementById("partCategory").value.trim();
    const brand = document.getElementById("partBrand").value.trim();
    const model = document.getElementById("partModel").value.trim();
    const year = document.getElementById("partYear").value.trim();
    const price = document.getElementById("partPrice").value.trim();
    const stock_quantity = document.getElementById("partStock").value.trim();

    const resultBox = document.getElementById("addPartResult");

    if (!part_name || !category || !brand || !model || !year || !price || !stock_quantity) {
        resultBox.innerHTML = "Please fill in all fields.";
        return;
    }

    fetch("/add-part", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            part_name: part_name,
            category: category,
            brand: brand,
            model: model,
            year: parseInt(year),
            price: parseFloat(price),
            stock_quantity: parseInt(stock_quantity)
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            resultBox.innerHTML = data.message;

            document.getElementById("partName").value = "";
            document.getElementById("partCategory").value = "";
            document.getElementById("partBrand").value = "";
            document.getElementById("partModel").value = "";
            document.getElementById("partYear").value = "";
            document.getElementById("partPrice").value = "";
            document.getElementById("partStock").value = "";
        } else {
            resultBox.innerHTML = data.message || "Failed to add part.";
        }
    })
    .catch(error => {
        console.error(error);
        resultBox.innerHTML = "Error while adding part.";
    });
}

function loadAllParts() {
    const resultsBox = document.getElementById("allPartsResults");

    fetch("/all-parts")
        .then(response => response.json())
        .then(data => {
            if (data.length === 0) {
                resultsBox.innerHTML = "No parts in inventory.";
                return;
            }

            resultsBox.innerHTML = data.map(item => `
                <div style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
                    <strong>${item.part_name}</strong><br>
                    Category: ${item.category}<br>
                    Vehicle: ${item.brand} ${item.model} ${item.year}<br>
                    Price: $${item.price}<br>
                    Stock: ${item.stock_quantity}<br>

                    <div style="display: flex; gap: 10px; margin-top: 10px;">
                        <button onclick='editPart(${JSON.stringify(JSON.stringify(item))})' style="background: #3b82f6; border: none; padding: 6px 10px; border-radius: 6px; color: white;">
                            Edit
                        </button>

                        <button onclick="deletePart(${item.id})" style="background: #ff4d4d; border: none; padding: 6px 10px; border-radius: 6px; color: white;">
                            Delete
                        </button>
                    </div>
                </div>
            `).join("");
        })
        .catch(error => {
            console.error(error);
            resultsBox.innerHTML = "Error while loading inventory.";
        });
}

function deletePart(id) {
    if (!confirm("Are you sure you want to delete this part?")) return;

    fetch(`/delete-part/${id}`, {
        method: "DELETE"
    })
    .then(res => res.json())
    .then(() => {
        loadAllParts();
    })
    .catch(err => {
        console.error(err);
        alert("Error deleting part");
    });
}

function editPart(itemString) {
    const item = JSON.parse(itemString);

    document.getElementById("partName").value = item.part_name;
    document.getElementById("partCategory").value = item.category;
    document.getElementById("partBrand").value = item.brand;
    document.getElementById("partModel").value = item.model;
    document.getElementById("partYear").value = item.year;
    document.getElementById("partPrice").value = item.price;
    document.getElementById("partStock").value = item.stock_quantity;

    editingPartId = item.id;

    document.getElementById("partSubmitButton").innerText = "Update Part";
    document.getElementById("addPartResult").innerHTML = "Editing selected part...";
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
}

function handlePartSubmit() {
    if (editingPartId === null) {
        addPart();
    } else {
        updatePart();
    }
}

function updatePart() {
    const part_name = document.getElementById("partName").value.trim();
    const category = document.getElementById("partCategory").value.trim();
    const brand = document.getElementById("partBrand").value.trim();
    const model = document.getElementById("partModel").value.trim();
    const year = document.getElementById("partYear").value.trim();
    const price = document.getElementById("partPrice").value.trim();
    const stock_quantity = document.getElementById("partStock").value.trim();

    const resultBox = document.getElementById("addPartResult");

    if (!part_name || !category || !brand || !model || !year || !price || !stock_quantity) {
        resultBox.innerHTML = "Please fill in all fields.";
        return;
    }

    fetch(`/update-part/${editingPartId}`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            part_name: part_name,
            category: category,
            brand: brand,
            model: model,
            year: parseInt(year),
            price: parseFloat(price),
            stock_quantity: parseInt(stock_quantity)
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            resultBox.innerHTML = data.message;

            document.getElementById("partName").value = "";
            document.getElementById("partCategory").value = "";
            document.getElementById("partBrand").value = "";
            document.getElementById("partModel").value = "";
            document.getElementById("partYear").value = "";
            document.getElementById("partPrice").value = "";
            document.getElementById("partStock").value = "";

            editingPartId = null;
            document.getElementById("partSubmitButton").innerText = "Add Part";

            loadAllParts();
        } else {
            resultBox.innerHTML = data.message || "Failed to update part.";
        }
    })
    .catch(error => {
        console.error(error);
        resultBox.innerHTML = "Error while updating part.";
    });
}

initializeAISearchForm();
