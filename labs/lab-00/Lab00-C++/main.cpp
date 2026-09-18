#include <iostream>
#include <iomanip>
#include <vector>
#include <string>
using namespace std;

string summarizeRanges(const vector<int>& values)
{
    string result = "";

    if (values.empty()) return "none\n";

    int start = values[0];

    for (int i = 1; i <= values.size(); i++)
    {
        if (i == values.size() || values[i] != values[i - 1] + 1)
        {
            if (!result.empty()) result += ", ";

            if (start == values[i - 1]) result += to_string(start);
            else result += to_string(start) + "-" + to_string(values[i - 1]);

            if (i < values.size()) start = values[i];
        }
    }

    result += "\n";

    return result;
}

int main() 
{
    vector<int> arr = { 1, 2, 3, 5, 7, 8, 9, 12 };  // Mixed Ranges and Values
    vector<int> arr1 = {};                          // Empty and Single-Value Lists
    vector<int> arr2 = { 3, 4, 5, 6, 7 };           // One Continuous Range
    vector<int> arr3 = { 0, 10, 20 };               // Isolated Values

    cout << summarizeRanges(arr);   // 1-3, 5, 7-9, 12
    cout << summarizeRanges(arr1);  // none
    cout << summarizeRanges(arr2);  // 3-7
    cout << summarizeRanges(arr3);  // 0, 10, 20
}

/*
Start and finish times
    Started Sep 9th around 8pm and finished around 1am on the 11th. I took many breaks.

Total working time
    Around 1.5 hours, I think.

Any bugs or difficulties you encountered
    I had to look up how to use vectors again because I started without them and realized
    early on that I was making things WAY harder for myself with int arr[]. The veector
    library had so much stuff that I was trying to use before realizing it was from the
    vector library. Like, I was using .size and .empty before I included the library.

    Didn't include `if (!result.empty())` at first, which started every new line with a comma.

    Got the error "Vector subscript out of range" and had to look up help. It was happening
    after the first array. Moved around the main and figured out it was because of the empty
    list. The code was accessing values[0] before checking if it was empty and values[0] 
    doesn't exist in arr1 so it hit me with an error. I just moved the `int start = values[0];`
    line down after checking if the list was empty.

    Most of my struggle was looking at old notes.
*/