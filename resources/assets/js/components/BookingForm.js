
import { view, html, createSignal, createEffect } from '#rawnode';


export function BookingForm(params) {
    // 1. Setup State
    // params comes from PHP: @live('BookingForm', ['price' => 150])
    const [nights, setNights] = createSignal(1);
    const price = Number(params.price) || 0;
    const roomId = params.room_id;

    // 2. Computed Logic
    const total = () => nights() * price;

    // 3. Actions
    const bookNow = () => {
        if (nights() < 1) return alert("Please select at least 1 night.");
        alert(`Request sent for Room ${roomId}! Total: $${total()}`);
    };

    // 4. The View
    return view(`
        <div class="p-6 bg-white border border-gray-200 rounded-xl shadow-sm">
            <h3 class="text-xl font-bold text-gray-800 mb-4">Book this Stay</h3>

            <div class="flex justify-between mb-4 text-sm text-gray-600">
                <span>Price per night</span>
                <span class="font-bold text-gray-900">$${price}</span>
            </div>

            <div class="mb-6">
                <label class="block text-xs font-bold text-gray-500 uppercase mb-1">
                    Nights
                </label>
                <input
                    type="number"
                    rn-model="nights"
                    min="1"
                    class="w-full p-2 border border-gray-300 rounded font-mono text-lg"
                >
            </div>

            <div class="flex justify-between items-center py-4 border-t border-gray-100 mb-4">
                <span class="font-bold text-gray-700">Total</span>
                <span class="text-3xl font-bold text-blue-600">
                    $ {{ total() }}
                </span>
            </div>

            <button
                @click="bookNow()"
                class="w-full py-3 text-white bg-blue-600 rounded-lg hover:bg-blue-700 font-bold"
            >
                Reserve Now
            </button>
        </div>
    `, {
        nights, setNights, total, bookNow
    });
}
