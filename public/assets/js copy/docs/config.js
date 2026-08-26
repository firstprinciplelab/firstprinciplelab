tailwind.config = {
    theme: {
        extend: {
            colors: {
                brand: {
                    50: "#eef2ff",
                    100: "#e0e7ff", // Sidebar active
                    500: "#6366f1", // Indigo (Primary)
                    600: "#4f46e5", // Darker Indigo
                    900: "#312e81",
                },
            },
            typography: {
                DEFAULT: {
                    css: {
                        maxWidth: "100ch", // Wider reading area
                        pre: null, // Disable default pre styling so we can use our VS Code theme
                        code: null, // Disable default code styling
                        "code::before": { content: '""' },
                        "code::after": { content: '""' },
                    },
                },
            },
        },
    },
};
