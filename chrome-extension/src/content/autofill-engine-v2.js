// Enhanced Autofill Engine V2 - Next-Gen Smart Autofill
// Features: Strict Regex Matching, Smart DOM Traversal, Radio Groups, Select Fuzzy Match, Mutation Observation

class AutofillEngineV2 {
    constructor() {
        this.fields = [];
        this.classified = [];
        this.userData = null;
        this.totalFields = 0;
        this.filledCount = 0;
        this.observer = null;
        this.isScanning = false;
        this.processedElements = new Set();
    }

    // Main entry point for autofill
    async performAutofill(userData) {
        this.userData = userData;
        this.fields = [];
        this.classified = [];
        this.filledCount = 0;
        this.processedElements.clear();

        console.log('[jobNinjas AutofillV2] Starting enhanced autofill sequence...');

        // PHASE 1: Scan initially visible fields
        await this.scanPhase();

        // Send preliminary results
        this.reportScanResults();

        // PHASE 2: Fill fields
        await this.fillPhase();

        // PHASE 3: Watch for dynamic changes (e.g., multi-step forms)
        this.startMutationObserver();

        console.log(`[jobNinjas AutofillV2] Initial sequence complete. Filled ${this.filledCount}/${this.classified.length} fields.`);

        return {
            total: this.classified.length,
            filled: this.filledCount,
            labels: this.classified.filter(f => f.filled).map(f => f.label)
        };
    }

    reportScanResults() {
        chrome.runtime.sendMessage({
            type: 'AUTOFILL_SCAN_COMPLETE',
            total: this.classified.length,
            fields: this.classified.map(f => ({ label: f.label, type: f.type }))
        });
    }

    startMutationObserver() {
        if (this.observer) this.observer.disconnect();

        this.observer = new MutationObserver((mutations) => {
            let shouldRescan = false;
            for (const mutation of mutations) {
                if (mutation.addedNodes.length > 0) {
                    // Check if added nodes contain form inputs
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === 1 && (node.querySelector('input, select, textarea') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(node.tagName))) {
                            shouldRescan = true;
                            break;
                        }
                    }
                }
            }

            if (shouldRescan && !this.isScanning) {
                console.log('[jobNinjas] New fields detected, triggering rescan...');
                this.scanAndFillNewFields();
            }
        });

        this.observer.observe(document.body, { childList: true, subtree: true });
    }

    async scanAndFillNewFields() {
        if (this.isScanning) return;
        this.isScanning = true;

        // Small delay to let DOM settle
        await this.sleep(500);

        // Find NEW fields only
        const inputs = this.getPotentialInputs();
        let newFieldsFound = 0;

        for (const input of inputs) {
            if (!this.processedElements.has(input) && this.isVisible(input) && !input.disabled && !input.readOnly) {
                const context = this.getFieldContext(input);
                const type = this.classifyField(context, input);

                if (type !== 'unknown') {
                    const fieldObj = {
                        element: input,
                        context,
                        type,
                        label: this.extractLabel(input) || type,
                        filled: false
                    };
                    this.classified.push(fieldObj);
                    this.processedElements.add(input);

                    // Auto-fill this new field immediately
                    const value = this.getValueForField(type, fieldObj.label || fieldObj.context || '');
                    if (value) {
                        const success = await this.fillField(fieldObj.element, value, fieldObj.type);
                        if (success) {
                            fieldObj.filled = true;
                            this.filledCount++;
                            this.reportProgress(fieldObj);
                        }
                    }
                    newFieldsFound++;
                }
            }
        }

        if (newFieldsFound > 0) {
            console.log(`[jobNinjas] Rescan found and processed ${newFieldsFound} new fields.`);
        }

        this.isScanning = false;
    }

    // PHASE 1: Scan and classify all form fields
    async scanPhase() {
        this.isScanning = true;
        console.log('[jobNinjas AutofillV2] Phase 1: Scanning... DOM Deep Dive');

        const inputs = this.getPotentialInputs();

        for (const input of inputs) {
            if (this.isVisible(input) && !input.disabled && !input.readOnly) {
                const context = this.getFieldContext(input);
                const type = this.classifyField(context, input);
                const label = this.extractLabel(input);

                const fieldObj = {
                    element: input,
                    context,
                    type,
                    label: label || type || 'Unknown Field',
                    filled: false
                };

                this.classified.push(fieldObj);
                this.processedElements.add(input);
            }
        }

        console.log(`[jobNinjas] Classification Results:`, this.classified.map(c => `${c.label} -> ${c.type}`));
        this.totalFields = this.classified.filter(c => c.type !== 'unknown').length;
        this.isScanning = false;
    }

    getPotentialInputs() {
        // Expanded selector list for robust detection
        return document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="image"]), select, textarea, [role="combobox"], [role="textbox"], [role="checkbox"], [role="radio"]');
    }

    // PHASE 2: Fill all classified fields
    async fillPhase() {
        console.log('[jobNinjas AutofillV2] Phase 2: Filling fields...');

        for (const field of this.classified) {
            if (field.type === 'unknown') continue;

            const context = field.label || field.context || '';
            let value = this.getValueForField(field.type, context);

            // Handle Smart Answers for open-ended questions
            if (field.type === 'smartAnswer' && this.userData && this.userData.token) {
                console.log(`[jobNinjas] Generating smart answer for: ${field.label}`);

                // UX: Show thinking state
                field.element.value = "Generating optimal answer with AI...";
                field.element.dispatchEvent(new Event('input', { bubbles: true }));

                const answer = await this.generateSmartAnswer(field.label || field.context, this.userData.resume_text);
                if (answer) {
                    value = answer;
                }
            }

            if (value !== null && value !== undefined) {
                const success = await this.fillField(field.element, value, field.type);
                if (success) {
                    field.filled = true;
                    this.filledCount++;
                    await this.sleep(50); // Small delay for visual effect
                    this.reportProgress(field);
                }
            }
        }
    }

    reportProgress(field) {
        chrome.runtime.sendMessage({
            type: 'FIELD_FILLED',
            label: field.label,
            progress: Math.round((this.filledCount / this.totalFields) * 100)
        });
    }

    async generateSmartAnswer(question, context) {
        return new Promise((resolve) => {
            chrome.runtime.sendMessage({
                type: 'GENERATE_SMART_ANSWER',
                payload: {
                    question,
                    context,
                    token: this.userData.token
                }
            }, (response) => {
                if (chrome.runtime.lastError || !response || !response.success) {
                    console.warn('Smart answer generation failed', response?.error);
                    resolve(null);
                } else {
                    resolve(response.answer);
                }
            });
        });
    }

    // --- CLASSIFICATION ENGINE ---

    classifyField(context, element) {
        const ctx = context.toLowerCase();
        const tagName = element.tagName.toLowerCase();
        const type = element.type?.toLowerCase();
        const nameAttr = (element.name || '').toLowerCase();
        const idAttr = (element.id || '').toLowerCase();

        // 1. Strict Regex Matching for High Accuracy
        // We use word boundaries (\b) to avoid partial matches (e.g. "phone" inside "microphone")

        const patterns = {
            prefix: /\b(prefix|title|salutation)\b/i,
            pronouns: /\b(pronoun|pronouns)\b/i,
            firstName: /\b(first\s*name|given\s*name|f\s*name|fname)\b|legal_name\.first_name/i,
            middleName: /\b(middle\s*name|m\s*name|mname)\b/i,
            lastName: /\b(last\s*name|family\s*name|surname|l\s*name|lname)\b|legal_name\.last_name/i,
            fullName: /\b(full\s*name|your\s*name|applicant\s*name)\b/i,
            email: /\b(email|e-mail)\b/i,
            phone: /\b(phone|mobile|cell|telephone|contact\s*number)\b/i,
            phoneType: /\b(device\s*type|phone\s*type|number\s*type)\b/i,
            phoneCountryCode: /\b(country\s*code|region\s*code|dial\s*code|phone\s*code)\b/i,
            confirmEmail: /\b(retype|confirm|verify)\s*email\b/i,

            // Address
            addressLine1: /\b(address\s*line\s*1|street\s*address|mailing\s*address|address1)\b/i,
            addressLine2: /\b(address\s*line\s*2|address2|apartment|suite|unit|bldg)\b/i,
            city: /\b(city|town|municipality)\b/i,
            state: /\b(state|province|region|territory)\b/i,
            zip: /\b(zip|postal|postcode)\b/i,
            country: /\b(country(?![\s\/-]*code)|nation)\b/i,

            // URLs - Enhanced for Social Profiles
            linkedin: /\b(linkedin|linked\s*in)\b/i,
            github: /\b(github|git\s*hub)\b/i,
            twitter: /\b(twitter|x\.com)\b/i,
            portfolio: /\b(portfolio|website|personal\s*site|personal\s*page|blog|web\s*page)\b/i,

            // Work Auth
            workAuthorization: /\b(authorized\s*to\s*work|legally\s*authorized|eligibility)\b/i,
            sponsorship: /\b(sponsorship|visa|require\s*sponsorship)\b/i,

            // Education
            school: /\b(school|university|college|institution)\b/i,
            degree: /\b(degree|education\s*level|qualification)\b/i,
            major: /\b(major|field\s*of\s*study|discipline)\b/i,
            gpa: /\b(gpa|grade\s*point)\b/i,
            graduationDate: /\b(graduation|completion\s*date)\b/i,

            // Employment
            currentCompany: /\b(current\s*company|employer|organization)\b/i,
            currentTitle: /\b(job\s*title|current\s*title|position)\b/i,
            yearsExperience: /\b(years\s*of\s*experience|total\s*experience)\b/i,
            priorEmployment: /\b(worked\s*at|employed\s*by|former\s*employee|previous\s*employment|previously\s*employed|employee\s*id|previously\s*worked|ever\s*worked|ever\s*been\s*issued)\b/i,

            // EEO
            gender: /\b(gender|sex)\b/i,
            race: /\b(race|ethnicity|heritage)\b/i,
            veteran: /\b(veteran|military)\b/i,
            disability: /\b(disability|handicapped)\b/i,

            // Generic Agreement
            agree: /\b(i\s*agree|terms|consent|certify)\b/i
        };

        // Check explicit attributes first (name, id) for very strong signals
        for (const [key, regex] of Object.entries(patterns)) {
            if (regex.test(nameAttr) || regex.test(idAttr)) return key;
        }

        // Check context (label text, aria, placeholders)
        for (const [key, regex] of Object.entries(patterns)) {
            if (regex.test(ctx)) return key;
        }

        // Special case: Full Name fallback
        if (ctx.includes('name') && !ctx.includes('first') && !ctx.includes('last') && !ctx.includes('middle') && !ctx.includes('user') && !ctx.includes('file')) {
            return 'fullName';
        }

        // Resume/Cover Letter
        if (type === 'file') {
            if (/\b(resume|cv|curriculum)\b/i.test(ctx)) return 'resumeUpload';
            if (/\b(cover\s*letter)\b/i.test(ctx)) return 'coverLetterUpload';
        }

        // Textarea classification
        if (tagName === 'textarea') {
            if (/\b(summary|bio|about\s*you)\b/i.test(ctx)) return 'summary';
            if (/\b(cover\s*letter)\b/i.test(ctx)) return 'coverLetter';
        }

        // Smart Question Detection
        const questionKeywords = ['describe', 'explain', 'why', 'tell us', 'what is', 'elaborate', 'please share', 'motivation'];
        if ((tagName === 'textarea' || (type === 'text' && ctx.length > 30)) && !type.includes('date') && !type.includes('email')) {
            if (ctx.includes('?') || this.matchesKeywords(ctx, questionKeywords)) {
                return 'smartAnswer';
            }
        }

        return 'unknown';
    }

    // Get value from userData for a specific field type
    getValueForField(type, context = '') {
        const u = this.userData;
        if (!u) return null;

        // Dynamic logic for Prior Employment
        if (type === 'priorEmployment') {
            const employmentHistory = u.employment_history || u.experience || [];
            const ctxLower = context.toLowerCase();

            // Iterate through user's companies
            for (const job of employmentHistory) {
                const rawCompany = job.company || job.employer || '';
                const company = this.cleanCompanyName(rawCompany).toLowerCase();

                if (!company || company.length < 2) continue;

                // Check if the cleaned company name exists in the question context
                // We use word boundaries to avoid partial word matches
                const escapedCompany = this.escapeRegExp(company);
                if (new RegExp(`\\b${escapedCompany}\\b`, 'i').test(ctxLower)) {
                    console.log(`[jobNinjas] Detect Prior Employment Match: "${company}" found in question.`);
                    return 'Yes';
                }
            }
            return 'No';
        }

        const mapping = {
            prefix: u.person?.prefix || (u.person?.gender === 'Male' ? 'Mr.' : 'Ms.'),
            firstName: u.person?.firstName || u.firstName || this.splitName(u).first,
            middleName: u.person?.middleName || u.middleName,
            lastName: u.person?.lastName || u.lastName || this.splitName(u).last,
            fullName: u.person?.fullName || u.fullName || u.name,
            email: u.person?.email || u.email,
            phone: u.person?.phone || u.phone,
            phoneType: 'Mobile',
            phoneCountryCode: this.getSafeString(u.address?.country || u.country || 'United States'),
            confirmEmail: u.person?.email || u.email,
            addressLine1: this.getSafeString(u.address?.line1 || u.line1 || (typeof u.address === 'string' ? u.address : '')),
            addressLine2: this.getSafeString(u.address?.line2 || u.line2),
            city: this.getSafeString(u.address?.city || u.city),
            state: this.getSafeString(u.address?.state || u.state),
            zip: this.getSafeString(u.address?.zip || u.zip || u.postalCode),
            country: this.getSafeString(u.address?.country || u.country || 'United States'),

            // Social & URLs - Normalize to https://
            linkedin: this.getSafeUrl(u.person?.linkedinUrl || u.linkedinUrl || u.linkedin || u.social?.linkedin),
            github: this.getSafeUrl(u.person?.githubUrl || u.githubUrl || u.github || u.social?.github),
            portfolio: this.getSafeUrl(u.person?.portfolioUrl || u.portfolioUrl || u.portfolio || u.website || u.social?.portfolio || u.social?.website),
            twitter: this.getSafeUrl(u.person?.twitterUrl || u.twitterUrl || u.twitter || u.social?.twitter),

            workAuthorization: u.work_authorization?.authorized_to_work || 'Yes',
            sponsorship: u.work_authorization?.requires_sponsorship_now || 'No',
            sponsorshipFuture: u.work_authorization?.requires_sponsorship_future || 'No',
            school: u.education?.[0]?.school || u.school,
            degree: u.education?.[0]?.degree || u.degree,
            major: u.education?.[0]?.major || u.major,
            gpa: u.education?.[0]?.gpa || u.gpa,
            graduationDate: u.education?.[0]?.graduation_date || u.graduationDate,
            currentCompany: u.employment_history?.[0]?.company || u.currentCompany,
            currentTitle: u.employment_history?.[0]?.title || u.currentTitle,
            yearsExperience: u.years_experience || u.yearsExperience,
            summary: u.summary || u.professional_summary,
            coverLetter: u.cover_letter_text || 'Please check my attached cover letter.',
            gender: u.sensitive?.gender || 'Prefer not to say',
            race: u.sensitive?.race || 'Prefer not to say',
            veteran: u.sensitive?.veteran || 'No',
            disability: u.sensitive?.disability || 'No',
            agree: true,
            pronouns: u.person?.pronouns || (u.sensitive?.gender === 'Male' ? 'He/Him' : u.sensitive?.gender === 'Female' ? 'She/Her' : 'They/Them')
        };

        return mapping[type] || null;
    }

    cleanCompanyName(name) {
        if (!name) return '';
        // Remove common corporate suffixes and punctuation
        return name
            .replace(/\b(inc|llc|ltd|corp|corporation|company|co|limited|pvt|public|systems|technologies|group|holdings|solutions|services)\b\.?/gi, '')
            .replace(/[^\w\s]/gi, '') // Remove punctuation like comma, dot
            .trim();
    }

    // Fill a single field with value
    async fillField(element, value, type) {
        if (!value || !element) return false;

        const tagName = element.tagName.toLowerCase();
        const inputType = element.type?.toLowerCase();

        try {
            // Select Dropdowns with Fuzzy Match
            if (tagName === 'select') {
                return this.fillSelect(element, value);
            }

            // Checkboxes & Radio Buttons
            if (inputType === 'checkbox' || inputType === 'radio') {
                return this.fillCheckboxRadio(element, value);
            }

            // File Inputs - Skip
            if (inputType === 'file') {
                return false;
            }

            // Standard Text Inputs
            element.focus();
            element.value = String(value);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            element.blur();

            return true;
        } catch (error) {
            console.error('[jobNinjas] Error filling field:', error);
            return false;
        }
    }

    // Advanced Select Filling with Levenshtein or Partial Match
    fillSelect(select, value) {
        const valueStr = String(value).toLowerCase();
        const options = Array.from(select.options); // Convert to array for easier handling

        // 1. Exact Value/Text Match
        const exactMatchIndex = options.findIndex(opt =>
            opt.value.toLowerCase() === valueStr || opt.text.toLowerCase() === valueStr
        );

        if (exactMatchIndex !== -1) {
            this.setSelectIndex(select, exactMatchIndex);
            return true;
        }

        // 2. Contains Match (e.g. "Mobile" matches "Mobile Phone")
        // Prioritize match at start of string
        const startsWithIndex = options.findIndex(opt =>
            opt.text.toLowerCase().startsWith(valueStr) || opt.value.toLowerCase().startsWith(valueStr)
        );

        if (startsWithIndex !== -1) {
            this.setSelectIndex(select, startsWithIndex);
            return true;
        }

        // 3. Synonym Match
        const synonyms = this.getSynonyms(valueStr);
        if (synonyms.length > 0) {
            for (const synonym of synonyms) {
                const synIndex = options.findIndex(opt =>
                    opt.text.toLowerCase().includes(synonym) || opt.value.toLowerCase().includes(synonym)
                );
                if (synIndex !== -1) {
                    this.setSelectIndex(select, synIndex);
                    return true;
                }
            }
        }

        // 4. General substring match
        const substringIndex = options.findIndex(opt =>
            opt.text.toLowerCase().includes(valueStr) || opt.value.toLowerCase().includes(valueStr) ||
            valueStr.includes(opt.text.toLowerCase())
        );

        if (substringIndex !== -1) {
            this.setSelectIndex(select, substringIndex);
            return true;
        }

        return false;
    }

    getSynonyms(value) {
        const val = value.toLowerCase().replace('.', ''); // normalize (mr. -> mr)
        const syns = {
            'male': ['man', 'cis male', 'cisgender male', 'he/him'],
            'female': ['woman', 'cis female', 'cisgender female', 'she/her'],
            'transgender': ['trans', 'trans male', 'trans female', 'transgender male', 'transgender female'],
            'prefer not to say': ['decline', 'choose not to', 'wish not to', 'do not wish', 'not to identify', 'prefer not to answer'],
            'mr': ['mister'],
            'ms': ['miss'],
            'mrs': ['missus'],
            'dr': ['doctor'],
            'mobile': ['cell', 'cellular', 'smart phone'],
            'landline': ['home', 'work', 'fixed'],
            'he/him': ['male', 'man', 'boy'],
            'she/her': ['female', 'woman', 'girl'],
            'they/them': ['non-binary', 'enby', 'genderqueer'],
            'veteran': ['protected veteran', 'i am a veteran', 'identify as a veteran'],
            'not a veteran': ['i am not a veteran', 'not identify as a veteran', 'non-veteran'],
            'disability': ['yes, i have a disability', 'identify as having a disability'],
            'no disability': ['no, i do not have a disability', 'no, i don\'t have a disability']
        };
        return syns[val] || [];
    }


    setSelectIndex(select, index) {
        if (select.selectedIndex !== index) {
            select.selectedIndex = index;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            select.dispatchEvent(new Event('input', { bubbles: true }));
            select.dispatchEvent(new Event('blur', { bubbles: true }));
        }
    }

    // Advanced Radio/Checkbox Filling
    fillCheckboxRadio(element, value) {
        const valueStr = String(value).toLowerCase();
        const context = this.getFieldContext(element).toLowerCase();
        const elValue = (element.value || '').toLowerCase();

        // 1. Yes/No/True/False logic
        if (['yes', 'true'].includes(valueStr)) {
            if (['yes', 'true', '1'].includes(elValue) || /\b(yes)\b/i.test(context)) {
                this.clickElement(element);
                return true;
            }
        }
        if (['no', 'false'].includes(valueStr)) {
            if (['no', 'false', '0'].includes(elValue) || /\b(no)\b/i.test(context)) {
                this.clickElement(element);
                return true;
            }
        }

        // 2. Exact Value Match
        if (elValue === valueStr) {
            this.clickElement(element);
            return true;
        }

        // 3. Synonym Match
        const synonyms = this.getSynonyms(valueStr);
        if (synonyms.length > 0) {
            for (const synonym of synonyms) {
                // Use strict boundary for short words, loose for phrases
                const regex = synonym.length < 4 ? new RegExp(`\\b${synonym}\\b`, 'i') : new RegExp(synonym, 'i');
                if (regex.test(context) || regex.test(elValue)) {
                    this.clickElement(element);
                    return true;
                }
            }
        }

        // 4. Context Match
        const regex = new RegExp(`\\b${valueStr}\\b`, 'i');
        if (regex.test(context) || regex.test(elValue)) {
            this.clickElement(element);
            return true;
        }

        return false;
    }

    clickElement(element) {
        if (!element.checked) {
            element.checked = true;
            element.click();
            element.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    // Smart DOM Traversal to find the REAL label - Enhanced for Google Forms
    getFieldContext(element) {
        const parts = [];

        // 1. Explicit Label (for=id)
        if (element.id) {
            const label = document.querySelector(`label[for="${element.id}"]`);
            if (label) parts.push(label.textContent);
        }

        // 2. Parent Label
        const parentLabel = element.closest('label');
        if (parentLabel && parentLabel !== element.parentElement) {
            parts.push(parentLabel.innerText);
        }

        // 3. Aria-LabelledBy (Critical for Google Forms & WCAG)
        const labelledBy = element.getAttribute('aria-labelledby');
        if (labelledBy) {
            const labelIds = labelledBy.split(/\s+/);
            for (const id of labelIds) {
                const labelEl = document.getElementById(id);
                if (labelEl) parts.push(labelEl.textContent);
            }
        }

        // 4. Attributes
        parts.push(element.name || '');
        parts.push(element.placeholder || '');
        parts.push(element.getAttribute('aria-label') || '');
        parts.push(element.getAttribute('title') || '');

        // 5. Container Traversal (Smart)
        // Look for the nearest container that likely holds the question.
        // Google Forms uses role="listitem" for questions.
        const container = element.closest('div[role="listitem"], div[role="radiogroup"], fieldset, .form-group, .question-container');
        if (container) {
            // Google Forms / General Heading
            const heading = container.querySelector('[role="heading"], legend, h1, h2, h3, h4, .question-title');
            if (heading) parts.push(heading.textContent);

            // Fallback: Get all text in container (if short enough to be relevant)
            if (container.innerText.length < 300) {
                parts.push(container.innerText);
            }
        } else {
            // Fallback if no container found: check previous sibling
            let prev = element.previousElementSibling;
            while (prev && ['br', 'hr'].includes(prev.tagName.toLowerCase())) {
                prev = prev.previousElementSibling;
            }
            if (prev && prev.textContent.length < 100) {
                parts.push(prev.textContent);
            }

            // Parent's previous sibling (common in table layouts)
            if (element.parentElement && element.parentElement.previousElementSibling) {
                const pPrev = element.parentElement.previousElementSibling;
                if (pPrev.textContent.length < 100) parts.push(pPrev.textContent);
            }
        }

        // Clean up
        return parts.join(' ').replace(/\s+/g, ' ').trim();
    }

    extractLabel(element) {
        // Simple extractor for UI display purposes
        if (element.id) {
            const label = document.querySelector(`label[for="${element.id}"]`);
            if (label) return label.textContent.trim();
        }
        return element.getAttribute('aria-label') || element.placeholder || element.name || '';
    }

    isVisible(element) {
        return !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
    }

    matchesKeywords(text, keywords) {
        return keywords.some(keyword => text.includes(keyword.toLowerCase()));
    }

    getSafeString(val) {
        if (!val) return '';
        if (typeof val === 'string') return val;
        // If it's an object with a 'name', 'text', or 'line1' property (common), return that
        if (typeof val === 'object') {
            return val.line1 || val.name || val.text || '';
        }
        return String(val);
    }

    getSafeUrl(val) {
        if (!val) return null;
        let url = String(val).trim();
        if (url.length === 0) return null;
        // Simple heuristic: if it doesn't start with http/https and looks like a domain, add https://
        if (!/^https?:\/\//i.test(url) && /[\w.-]+\.[a-z]{2,}/i.test(url)) {
            return 'https://' + url;
        }
        return url;
    }

    splitName(userData) {
        const fullName = userData.person?.fullName || userData.fullName || userData.name || '';
        const parts = fullName.trim().split(/\s+/);
        return {
            first: parts[0] || '',
            last: parts.slice(1).join(' ') || ''
        };
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    escapeRegExp(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
    }
}

// Export for use in content.js
window.AutofillEngineV2 = AutofillEngineV2;
