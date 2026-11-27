import random
import math

from datetime import datetime, timedelta

def number_to_timestamp(number):
    if number < 0 or number > 1000:
        raise ValueError("Number must be between 0 and 1000.")

    # Base date: 27th November 2026, 13:00 (for 0)
    base_date = datetime(2026, 11, 27, 13, 0, 0)

    # Total duration: 2 days and 10 hours (from 27th 13:00 to 29th 23:00)
    total_duration = timedelta(days=2, hours=10)

    # Calculate the fraction of the total duration
    fraction = number / 1000

    # Add the interpolated time to the base date
    interpolated_time = base_date + fraction * total_duration

    # Format the result as '2026-11-27 16:55:00+00'
    formatted_timestamp = interpolated_time.strftime('%Y-%m-%d %H:%M:%S+00')

    return formatted_timestamp


with open("out.txt", "w") as f:
    for i in range(1000):
        f.writelines(f"  (1, {max(math.floor(math.sin((i+1)/100)*2000), 0)}, '{number_to_timestamp(i)}'),\n")