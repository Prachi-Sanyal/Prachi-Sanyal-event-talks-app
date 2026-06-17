// State Management
let releases = [];
let filteredReleases = [];
const selectedIds = new Set();
let activeCategory = 'all';
let searchQuery = '';
let sortOrder = 'desc'; // 'desc' (newest first) or 'asc' (oldest first)
let currentComposerData = null; // Can hold either single update or array of updates

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const syncTimeEl = document.getElementById('sync-time');
const updateCountEl = document.getElementById('update-count');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const categoryPills = document.getElementById('category-pills');
const sortOrderBtn = document.getElementById('sort-order-btn');
const loadingSkeletons = document.getElementById('loading-skeletons');
const emptyState = document.getElementById('empty-state');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const updatesList = document.getElementById('updates-list');

// Floating Bar Elements
const floatingActionBar = document.getElementById('floating-action-bar');
const selectedCountNum = document.getElementById('selected-count-num');
const floatingTweetBtn = document.getElementById('floating-tweet-btn');
const floatingCopyBtn = document.getElementById('floating-copy-btn');
const floatingClearBtn = document.getElementById('floating-clear-btn');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const tweetTextarea = document.getElementById('tweet-textarea');
const previewDate = document.getElementById('preview-date');
const previewCategory = document.getElementById('preview-category');
const previewTextContent = document.getElementById('preview-text-content');
const hashtagButtons = document.querySelectorAll('.tag-pill');
const charCountEl = document.getElementById('char-count');
const progressRingCircle = document.getElementById('progress-ring-circle');
const copyTweetTextBtn = document.getElementById('copy-tweet-text-btn');
const submitTweetBtn = document.getElementById('submit-tweet-btn');

// Toast Element
const toastEl = document.getElementById('toast');
const toastMessageEl = document.getElementById('toast-message');
const toastIconEl = document.getElementById('toast-icon');

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh Button
    refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search Input
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = searchQuery ? 'flex' : 'none';
        applyFilters();
    });

    // Clear Search Button
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        applyFilters();
    });

    // Category Filter Pills
    categoryPills.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        
        document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        
        activeCategory = pill.dataset.category;
        applyFilters();
    });

    // Reset Filters button (in empty state)
    resetFiltersBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        
        document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        document.querySelector('.pill[data-category="all"]').classList.add('active');
        activeCategory = 'all';
        
        applyFilters();
    });

    // Sort order button
    sortOrderBtn.addEventListener('click', () => {
        sortOrder = sortOrder === 'desc' ? 'asc' : 'desc';
        const icon = sortOrderBtn.querySelector('i');
        const text = sortOrderBtn.querySelector('span');
        
        if (sortOrder === 'desc') {
            icon.className = 'fa-solid fa-arrow-down-short-wide';
            text.textContent = 'Newest First';
        } else {
            icon.className = 'fa-solid fa-arrow-up-short-wide';
            text.textContent = 'Oldest First';
        }
        
        renderReleases();
    });

    // Floating action bar buttons
    floatingClearBtn.addEventListener('click', clearSelection);
    
    floatingCopyBtn.addEventListener('click', () => {
        const textToCopy = getSelectedTextRepresentation();
        copyToClipboard(textToCopy);
    });

    floatingTweetBtn.addEventListener('click', () => {
        const selectedUpdates = releases.filter(r => selectedIds.has(r.id));
        if (selectedUpdates.length === 0) return;
        openTweetModal(selectedUpdates);
    });

    // Modal Close
    closeModalBtn.addEventListener('click', closeTweetModal);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) closeTweetModal();
    });

    // Textarea interaction
    tweetTextarea.addEventListener('input', updateCharCounter);

    // Hashtag Toggles
    hashtagButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            btn.classList.toggle('active');
            const tag = btn.dataset.tag;
            const isActive = btn.classList.contains('active');
            toggleHashtagInComposer(tag, isActive);
        });
    });

    // Modal Action Buttons
    copyTweetTextBtn.addEventListener('click', () => {
        copyToClipboard(tweetTextarea.value);
    });

    submitTweetBtn.addEventListener('click', () => {
        const tweetText = tweetTextarea.value;
        const encodedText = encodeURIComponent(tweetText);
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        window.open(twitterUrl, '_blank');
        closeTweetModal();
    });
}

// Fetch releases from Backend
async function fetchReleases(force = false) {
    // Show Loading state
    refreshBtn.disabled = true;
    refreshIcon.classList.add('spin-animation');
    loadingSkeletons.style.display = 'grid';
    updatesList.style.display = 'none';
    emptyState.style.display = 'none';

    try {
        const url = `/api/releases${force ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const result = await response.json();
        
        if (result.success) {
            releases = result.data;
            syncTimeEl.innerHTML = `<i class="fa-regular fa-clock"></i> Synced: ${result.last_updated}`;
            
            if (force) {
                showToast(result.refetched ? 'Feed refreshed successfully!' : 'Feed parsed (using cached data).');
            }
            
            applyFilters();
        } else {
            showToast(result.error || 'Failed to fetch release notes.', true);
            showErrorState();
        }
    } catch (error) {
        console.error('Fetch error:', error);
        showToast('Network error while connecting to server.', true);
        showErrorState();
    } finally {
        refreshBtn.disabled = false;
        refreshIcon.classList.remove('spin-animation');
        loadingSkeletons.style.display = 'none';
    }
}

// Apply Category & Search Filters
function applyFilters() {
    filteredReleases = releases.filter(item => {
        // Category Filter
        const matchesCategory = activeCategory === 'all' || 
            item.category.toLowerCase() === activeCategory.toLowerCase();
            
        // Search Filter
        const matchesSearch = !searchQuery || 
            item.date.toLowerCase().includes(searchQuery) ||
            item.category.toLowerCase().includes(searchQuery) ||
            item.text_content.toLowerCase().includes(searchQuery);
            
        return matchesCategory && matchesSearch;
    });

    renderReleases();
}

// Render filtered releases
function renderReleases() {
    // Sort array
    // Since feed dates are already chronological, we can just sort by raw_date
    const sorted = [...filteredReleases].sort((a, b) => {
        const dateA = new Date(a.raw_date);
        const dateB = new Date(b.raw_date);
        return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
    });

    updatesList.innerHTML = '';
    updateCountEl.textContent = `${sorted.length} update${sorted.length !== 1 ? 's' : ''}`;

    if (sorted.length === 0) {
        updatesList.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }

    emptyState.style.display = 'none';
    updatesList.style.display = 'grid';

    sorted.forEach(item => {
        const card = createCardElement(item);
        updatesList.appendChild(card);
    });
}

// Helper to highlight searched term in text
function highlightSearchText(text, search) {
    if (!search) return text;
    // Escape regex characters
    const escaped = search.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    return text.replace(regex, '<mark class="highlight">$1</mark>');
}

// Create Card DOM element
function createCardElement(item) {
    const card = document.createElement('div');
    card.className = `update-card ${selectedIds.has(item.id) ? 'selected' : ''}`;
    card.dataset.id = item.id;

    // Get badge category class
    const categoryClass = `pill-${item.category.toLowerCase()}` || 'pill-general';

    // Highlight search keywords
    const categoryLabel = highlightSearchText(item.category, searchQuery);
    const dateLabel = highlightSearchText(item.date, searchQuery);

    card.innerHTML = `
        <div class="card-selector">
            <i class="fa-solid fa-check"></i>
        </div>
        <div class="card-header">
            <div class="card-meta">
                <span class="card-date">${dateLabel}</span>
                <span class="card-date-sub"><i class="fa-solid fa-arrow-up-right-from-square"></i> Original release notes</span>
            </div>
            <span class="pill-badge ${categoryClass}">
                <i class="fa-solid ${getCategoryIcon(item.category)}"></i>
                ${categoryLabel}
            </span>
        </div>
        <div class="card-body">
            ${item.content}
        </div>
        <div class="card-footer">
            <button class="btn btn-secondary btn-sm copy-card-btn" title="Copy text content">
                <i class="fa-regular fa-copy"></i> Copy
            </button>
            <button class="btn btn-primary btn-sm tweet-card-btn" title="Tweet this update">
                <i class="fa-brands fa-x-twitter"></i> Tweet
            </button>
        </div>
    `;

    // Click handler to select/deselect card
    card.addEventListener('click', (e) => {
        // If click was inside interactive elements (buttons, links), don't toggle select
        if (e.target.closest('.card-footer') || e.target.closest('a') || e.target.closest('code')) {
            return;
        }
        toggleCardSelection(item.id);
    });

    // Copy Button click handler
    card.querySelector('.copy-card-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const formattedText = `BigQuery Release Note - [${item.category}] (${item.date}):\n\n${item.text_content}\n\nRead details: ${item.url || 'https://cloud.google.com/bigquery'}`;
        copyToClipboard(formattedText);
    });

    // Tweet Button click handler
    card.querySelector('.tweet-card-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openTweetModal(item);
    });

    // Original source link click handler (the title subtitle)
    card.querySelector('.card-date-sub').addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.url) {
            window.open(item.url, '_blank');
        }
    });

    return card;
}

// Get icon class matching category
function getCategoryIcon(category) {
    switch(category.toLowerCase()) {
        case 'feature': return 'fa-circle-plus';
        case 'announcement': return 'fa-bullhorn';
        case 'changed': return 'fa-pen-to-square';
        case 'issue': return 'fa-triangle-exclamation';
        case 'deprecated': return 'fa-trash-can';
        default: return 'fa-circle-info';
    }
}

// Toggle Selection
function toggleCardSelection(id) {
    if (selectedIds.has(id)) {
        selectedIds.delete(id);
    } else {
        selectedIds.add(id);
    }
    
    // Update card styling directly without re-rendering for performance/smooth transition
    const cardEl = document.querySelector(`.update-card[data-id="${id}"]`);
    if (cardEl) {
        cardEl.classList.toggle('selected');
    }

    updateFloatingActionBar();
}

// Clear all card selections
function clearSelection() {
    selectedIds.clear();
    document.querySelectorAll('.update-card').forEach(card => card.classList.remove('selected'));
    updateFloatingActionBar();
}

// Update state of floating bar
function updateFloatingActionBar() {
    const count = selectedIds.size;
    selectedCountNum.textContent = count;
    
    if (count > 0) {
        floatingActionBar.classList.add('show');
    } else {
        floatingActionBar.classList.remove('show');
    }
}

// Get text representing all selected updates combined
function getSelectedTextRepresentation() {
    const selectedUpdates = releases.filter(r => selectedIds.has(r.id));
    return selectedUpdates.map(item => {
        return `BigQuery [${item.category}] (${item.date}):\n${item.text_content}\nSource: ${item.url || 'N/A'}`;
    }).join('\n\n---\n\n');
}

// Copy String to Clipboard
function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard successfully!');
    }).catch(err => {
        console.error('Could not copy text: ', err);
        showToast('Failed to copy to clipboard.', true);
    });
}

// Toast Notifications
function showToast(message, isError = false) {
    toastMessageEl.textContent = message;
    
    if (isError) {
        toastEl.classList.add('error-toast');
        toastIconEl.className = 'fa-solid fa-circle-xmark';
    } else {
        toastEl.classList.remove('error-toast');
        toastIconEl.className = 'fa-solid fa-circle-check';
    }
    
    toastEl.classList.add('show');
    
    setTimeout(() => {
        toastEl.classList.remove('show');
    }, 3000);
}

// Show error state in content container
function showErrorState() {
    updatesList.style.display = 'none';
    emptyState.style.display = 'flex';
    emptyState.querySelector('.empty-icon').innerHTML = '<i class="fa-solid fa-circle-exclamation" style="color:#f43f5e"></i>';
    emptyState.querySelector('h3').textContent = 'Error Loading Feed';
    emptyState.querySelector('p').textContent = 'Could not fetch or parse the release notes. Check your network or refresh the feed.';
}

// Modal Composition Logic
function openTweetModal(data) {
    currentComposerData = data;
    tweetModal.classList.add('show');
    
    // Set up active hashtags default configuration
    hashtagButtons.forEach(btn => {
        if (btn.dataset.tag === '#BigQuery' || btn.dataset.tag === '#GoogleCloud') {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    const activeTags = getActiveHashtags();
    let initialText = "";

    if (Array.isArray(data)) {
        // Multiple items selected
        previewDate.textContent = "Multiple Dates";
        previewCategory.className = "pill-badge pill-general";
        previewCategory.innerHTML = `<i class="fa-solid fa-layer-group"></i> Multiple Select (${data.length})`;
        
        // Show summary previews inside modal preview
        previewTextContent.innerHTML = data.map(item => `• [${item.category}] ${item.text_content.substring(0, 80)}...`).join('<br>');
        
        initialText = generateMultipleTweetText(data, activeTags);
    } else {
        // Single item selected
        previewDate.textContent = data.date;
        
        // Badge styling inside modal
        previewCategory.className = `pill-badge pill-${data.category.toLowerCase()}`;
        previewCategory.innerHTML = `<i class="fa-solid ${getCategoryIcon(data.category)}"></i> ${data.category}`;
        
        previewTextContent.textContent = data.text_content;
        
        initialText = generateSingleTweetText(data, activeTags);
    }

    tweetTextarea.value = initialText;
    updateCharCounter();
}

function closeTweetModal() {
    tweetModal.classList.remove('show');
    currentComposerData = null;
}

// Get active hashtag arrays
function getActiveHashtags() {
    const tags = [];
    hashtagButtons.forEach(btn => {
        if (btn.classList.contains('active')) {
            tags.push(btn.dataset.tag);
        }
    });
    return tags;
}

// Smart Tweet generator: handles X's 23 character URL weight automatically
function generateSingleTweetText(update, activeTags = []) {
    const dateStr = update.date;
    const category = update.category;
    const link = update.url || 'https://cloud.google.com/bigquery';
    
    const header = `🚀 BigQuery [${category}] (${dateStr}):\n`;
    const linkPart = `\n\nRead details: ${link}`;
    const tagsPart = activeTags.length > 0 ? `\n\n${activeTags.join(' ')}` : '';
    
    // Calculate length for X (where URLs count as 23 chars)
    const urlLengthForX = 23;
    const metaLengthForX = header.length + (linkPart.length - link.length + urlLengthForX) + tagsPart.length;
    
    const maxBodyLength = 280 - metaLengthForX - 5; // 5 chars buffer
    
    let bodyText = update.text_content;
    if (bodyText.length > maxBodyLength) {
        bodyText = bodyText.substring(0, maxBodyLength).trim() + '...';
    }
    
    return `${header}${bodyText}${linkPart}${tagsPart}`;
}

// Multiple items selection tweet formatting
function generateMultipleTweetText(updates, activeTags = []) {
    const header = `🚀 New BigQuery Updates:\n`;
    const linkPart = `\n\nDocs: https://cloud.google.com/bigquery/docs/release-notes`;
    const tagsPart = activeTags.length > 0 ? `\n\n${activeTags.join(' ')}` : '';
    
    const urlLengthForX = 23;
    const metaLengthForX = header.length + (linkPart.length - 49 + urlLengthForX) + tagsPart.length;
    
    const availableBodyLength = 280 - metaLengthForX;
    
    let bodyText = "";
    const itemsCount = updates.length;
    const spacePerItem = Math.floor(availableBodyLength / itemsCount) - 3;
    
    updates.forEach(up => {
        let upText = up.text_content;
        const itemHeader = `- [${up.category}]: `;
        const maxItemBody = spacePerItem - itemHeader.length;
        
        if (upText.length > maxItemBody) {
            upText = upText.substring(0, maxItemBody).trim() + '...';
        }
        
        bodyText += `${itemHeader}${upText}\n`;
    });
    
    return `${header}${bodyText.trim()}${linkPart}${tagsPart}`;
}

// Toggle hashtag directly inside the composer textarea
function toggleHashtagInComposer(hashtag, add) {
    let text = tweetTextarea.value;
    
    if (add) {
        if (!text.includes(hashtag)) {
            // Find if there are hashtags already
            // If so, append. If not, add two newlines and the hashtag
            const tags = getActiveHashtags();
            // Simple approach: append at the end
            tweetTextarea.value = text.trim() + " " + hashtag;
        }
    } else {
        // Remove the hashtag
        const regex = new RegExp(`\\s*${hashtag}\\b`, 'gi');
        tweetTextarea.value = text.replace(regex, '').trim();
    }
    
    updateCharCounter();
}

// Update the visual character counter circle and label
function updateCharCounter() {
    const text = tweetTextarea.value;
    
    // We must count URL weights correctly: any http:// or https:// URL counts as 23 characters on X.
    const urlRegex = /https?:\/\/[^\s]+/g;
    let computedLength = text.length;
    
    const urls = text.match(urlRegex) || [];
    urls.forEach(url => {
        computedLength = computedLength - url.length + 23;
    });
    
    const limit = 280;
    const remaining = limit - computedLength;
    
    charCountEl.textContent = remaining;
    
    // Color states
    charCountEl.classList.remove('warning', 'danger');
    if (remaining <= 20 && remaining > 0) {
        charCountEl.classList.add('warning');
    } else if (remaining <= 0) {
        charCountEl.classList.add('danger');
    }
    
    // Update SVG Progress Ring
    const radius = 14;
    const circumference = 2 * Math.PI * radius; // ~88
    
    // Calculate progress percentage
    const percent = Math.min(Math.max((computedLength / limit) * 100, 0), 100);
    const offset = circumference - (percent / 100) * circumference;
    
    progressRingCircle.style.strokeDashoffset = offset;
    
    // Change progress ring stroke color based on remaining chars
    if (remaining <= 0) {
        progressRingCircle.style.stroke = '#f43f5e'; // Red
    } else if (remaining <= 20) {
        progressRingCircle.style.stroke = '#fbbf24'; // Yellow
    } else {
        progressRingCircle.style.stroke = '#38bdf8'; // Twitter Blue
    }
    
    // Disable tweet button if over character limit or empty
    submitTweetBtn.disabled = (computedLength > limit || computedLength === 0);
}
