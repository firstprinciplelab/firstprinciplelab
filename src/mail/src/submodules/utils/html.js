// export const html = (strings, ...values) =>
//     strings.raw.reduce((acc, str, i) => acc + (values[i - 1] || ``) + str);
exports.html = (strings, ...values) => strings.reduce((result, str, i) => result + str + (values[i] !== undefined ? values[i] : ""), "");

/**
 * Update the attributes of oldNode to match those of newNode.
 */
exports.updateAttributes = (oldNode, newNode) => {
    // Set new and updated attributes.
    Array.from(newNode.attributes).forEach((attr) => {
        if (oldNode.getAttribute(attr.name) !== attr.value) {
            oldNode.setAttribute(attr.name, attr.value);
        }
    });
    // Remove old attributes that don't exist in newNode.
    Array.from(oldNode.attributes).forEach((attr) => {
        if (!newNode.hasAttribute(attr.name)) {
            oldNode.removeAttribute(attr.name);
        }
    });
};

/**
 * Recursively diff and patch the DOM from oldNode to newNode.
 * @param {Node} parent - The parent node containing oldNode.
 * @param {Node} oldNode - The current DOM node.
 * @param {Node} newNode - The new DOM node.
 */
exports.diffAndPatch = (parent, oldNode, newNode) => {
    console.log("================================a sdafasf");
    // If nodes are different type or tag name, replace oldNode.
    if (oldNode.nodeType !== newNode.nodeType || oldNode.nodeName !== newNode.nodeName) {
        parent.replaceChild(newNode.cloneNode(true), oldNode);
        return;
    }

    // If text nodes, update text content if different.
    if (oldNode.nodeType === Node.TEXT_NODE) {
        if (oldNode.textContent !== newNode.textContent) {
            oldNode.textContent = newNode.textContent;
        }
        return;
    }

    // Update attributes.
    updateAttributes(oldNode, newNode);

    // Recursively diff children.
    const oldChildren = oldNode.childNodes;
    const newChildren = newNode.childNodes;
    const commonLength = Math.min(oldChildren.length, newChildren.length);

    for (let i = 0; i < commonLength; i++) {
        diffAndPatch(oldNode, oldChildren[i], newChildren[i]);
    }

    // Append extra new children.
    for (let i = commonLength; i < newChildren.length; i++) {
        oldNode.appendChild(newChildren[i].cloneNode(true));
    }

    // Remove extra old children.
    for (let i = oldChildren.length - 1; i >= commonLength; i--) {
        oldNode.removeChild(oldChildren[i]);
    }
};


