import React, { useLayoutEffect, useRef } from 'react';

export default function AutoResizeTextarea({ value = '', onChange, placeholder = '', className = '', ...props }) {
    const textareaRef = useRef(null);

    const resize = () => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    };

    useLayoutEffect(() => {
        resize();
    }, [value]);

    return (
        <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => {
                if (onChange) onChange(e);
                resize();
            }}
            placeholder={placeholder}
            className={`overflow-hidden resize-none ${className}`}
            {...props}
        />
    );
}
