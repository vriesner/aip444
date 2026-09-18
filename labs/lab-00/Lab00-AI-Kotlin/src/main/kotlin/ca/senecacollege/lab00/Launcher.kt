package ca.senecacollege.lab00

fun summarizeRanges(values: List<Int>): String {
    if (values.isEmpty()) {
        return "none"
    }

    val result = StringBuilder()
    var start = values[0]

    for (i in 1..values.size) {
        // We reached the end of the list,
        // or the current number is no longer consecutive.
        if (i == values.size || values[i] != values[i - 1] + 1) {

            if (result.isNotEmpty()) {
                result.append(", ")
            }

            // Isolated value
            if (start == values[i - 1]) {
                result.append(start)
            }
            // Range
            else {
                result.append(start)
                result.append("-")
                result.append(values[i - 1])
            }

            // Start the next range
            if (i < values.size) {
                start = values[i]
            }
        }
    }

    return result.toString()
}

fun main() {
    val arr = listOf(1, 2, 3, 5, 7, 8, 9)
    val arr1 = emptyList<Int>()
    val arr2 = listOf(7)
    val arr3 = listOf(1, 2, 3, 4, 5)
    val arr4 = listOf(1, 3, 5, 7)
    val arr5 = listOf(0, 10, 20)
    val arr6 = listOf(0, 1, 2, 6, 7, 10)

    println(summarizeRanges(arr))
    println(summarizeRanges(arr1))
    println(summarizeRanges(arr2))
    println(summarizeRanges(arr3))
    println(summarizeRanges(arr4))
    println(summarizeRanges(arr5))
    println(summarizeRanges(arr6))
}